// Product recommendation = semantic search + search-history personalization +
// marketing injection. Pure, LLM-free, and reusable: the search_products tool
// and the /api/products/search route both call this so ranking stays consistent.
import type { Product } from "../types";
import { getMarketingPool, getPopular } from "../db/products";
import { sessionStore } from "../db/session";
import { trace } from "../debug";
import { vectorStore, type ProductFilters } from "../db/vector";

export type RecReason = "match" | "personalized" | "marketing" | "popular";

export interface Recommendation {
  product: Product;
  reason: RecReason;
  score: number;
}

export interface RecommendOptions {
  sessionId?: string;
  filters?: ProductFilters;
  limit?: number;
}

// Where the injected marketing item lands in the result list (architecture
// "Feature 5" suggests position 3-4) and how much a recently-browsed category
// nudges a semantic result.
const MARKETING_SLOT = 3;
const PERSONALIZATION_BOOST = 0.05;

export async function recommendProducts(
  query: string,
  opts: RecommendOptions = {},
): Promise<Recommendation[]> {
  const limit = opts.limit ?? 6;
  trace("recommend", "4a. recommendProducts()", { query, filters: opts.filters, limit });
  const scored = await vectorStore.search(query, { filters: opts.filters, k: limit });
  trace("recommend", "4b. vectorStore.search →", {
    count: scored.length,
    method: scored[0]?.method,
    top: scored.slice(0, 3).map((s) => `${s.product.name} (${s.score.toFixed(3)})`),
  });
  const recentCategories = opts.sessionId ? sessionStore.getRecentCategories(opts.sessionId) : [];

  let recs: Recommendation[];

  if (scored.length === 0) {
    // No semantic/keyword match → popular products fallback (mitigates "poor matches").
    recs = getPopular(limit).map((product) => ({ product, reason: "popular" as const, score: 0 }));
  } else {
    // Mild personalization: bump vector hits in categories the user recently browsed.
    const boosted = scored.map((s) => {
      const personalized = s.method === "vector" && recentCategories.includes(s.product.category);
      return { s, adjusted: s.score + (personalized ? PERSONALIZATION_BOOST : 0), personalized };
    });
    boosted.sort((a, b) => b.adjusted - a.adjusted);
    recs = boosted.slice(0, limit).map(({ s, personalized }) => ({
      product: s.product,
      reason: personalized ? ("personalized" as const) : ("match" as const),
      score: s.score,
    }));
  }

  // Inject one relevant marketing-featured product (not already shown).
  const present = new Set(recs.map((r) => r.product.id));
  const contextCategory = opts.filters?.category ?? recs[0]?.product.category;
  const promo = getMarketingPool({ category: contextCategory }).find(
    (p) => !present.has(p.id) && (!opts.filters?.category || p.category === opts.filters.category),
  );
  if (promo) {
    recs.splice(Math.min(MARKETING_SLOT, recs.length), 0, { product: promo, reason: "marketing", score: 0 });
  }

  trace("recommend", "4c. final recs", {
    count: recs.length,
    reasons: recs.reduce<Record<string, number>>((acc, r) => ({ ...acc, [r.reason]: (acc[r.reason] ?? 0) + 1 }), {}),
    names: recs.map((r) => r.product.name),
  });
  return recs;
}
