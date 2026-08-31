// Product recommendation = semantic search + search-history personalization +
// result diversification + marketing injection. Pure, LLM-free, and reusable: the
// search_products tool and the /api/products/search route both call this so
// ranking stays consistent.
import type { Product } from "../types";
import { getMarketingPool, getPopular, productFamily } from "../db/products";
import { sessionStore } from "../db/session";
import { trace } from "../debug";
import { vectorStore, type ProductFilters } from "../db/vector";

export type RecReason = "match" | "personalized" | "marketing" | "popular" | "fallback";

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

// Diversification. The generated catalog expands each base item across grades and
// pack sizes, so those variants carry near-identical embedding text and one
// weakly-matching family could occupy every slot (measured: 8 of 9 results were
// Caramel Apple Tartlets). Over-fetch, then cap per family and per subcategory.
const OVERFETCH = 4;
const MAX_PER_FAMILY = 2;
const MAX_PER_SUBCATEGORY = 4;

/**
 * Enforce the variety caps over an already-ranked list.
 *
 * Filling short pages needs care: relaxing both caps at once lets the flooding
 * back in (a dessert query has only one natural subcategory, so hitting the
 * subcategory cap would top up with more of the same base item). So relax in
 * stages — subcategory first, family last:
 *
 *   1. both caps          — the diverse ideal
 *   2. family cap only    — a single-subcategory query ("desserts…") is legitimate
 *   3. no caps            — a genuinely narrow query ("wagyu ribeye") is one family
 *
 * Each stage appends in rank order, so results are diversity-first rather than
 * strictly score-ordered — deliberate: the point is to get distinct products into
 * the top slots that the UI actually shows.
 */
function diversify(recs: Recommendation[], limit: number): Recommendation[] {
  const STAGES = [
    { family: MAX_PER_FAMILY, subcategory: MAX_PER_SUBCATEGORY },
    { family: MAX_PER_FAMILY, subcategory: Infinity },
    { family: Infinity, subcategory: Infinity },
  ];

  const kept: Recommendation[] = [];
  const taken = new Set<string>();
  const perFamily = new Map<string, number>();
  const perSubcategory = new Map<string, number>();

  for (const caps of STAGES) {
    if (kept.length >= limit) break;
    for (const rec of recs) {
      if (kept.length >= limit) break;
      if (taken.has(rec.product.id)) continue;

      const family = productFamily(rec.product);
      const subcategory = `${rec.product.category}/${rec.product.subcategory}`;
      if ((perFamily.get(family) ?? 0) >= caps.family) continue;
      if ((perSubcategory.get(subcategory) ?? 0) >= caps.subcategory) continue;

      perFamily.set(family, (perFamily.get(family) ?? 0) + 1);
      perSubcategory.set(subcategory, (perSubcategory.get(subcategory) ?? 0) + 1);
      taken.add(rec.product.id);
      kept.push(rec);
    }
  }

  return kept;
}

export async function recommendProducts(
  query: string,
  opts: RecommendOptions = {},
): Promise<Recommendation[]> {
  const limit = opts.limit ?? 6;
  trace("recommend", "4a. recommendProducts()", { query, filters: opts.filters, limit });
  // Over-fetch so diversification has alternatives to promote when one variant
  // family dominates the raw semantic ranking.
  const scored = await vectorStore.search(query, { filters: opts.filters, k: limit * OVERFETCH });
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
    // Boost BEFORE diversifying so personalized items survive the variety caps.
    const ranked = boosted.map(({ s, personalized }) => ({
      product: s.product,
      // "fallback" = came from the lexical path, i.e. no trustworthy semantic
      // match. Surfaced to the agent so it can say the match is approximate.
      reason: personalized ? ("personalized" as const) : s.method === "keyword" ? ("fallback" as const) : ("match" as const),
      score: s.score,
    }));
    recs = diversify(ranked, limit);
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
