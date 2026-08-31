// Hosted vector search via Upstash Vector (production swap for InMemoryVectorStore).
//
// Upstash embeds text server-side (index created with a built-in embedding model),
// so we send the raw query as `data` — no local model, no native deps, works on
// Vercel serverless. The catalog stays the record store; we hydrate full products
// from products.ts by id. Selected in vector.ts when UPSTASH_VECTOR_REST_URL is set.
import { Index } from "@upstash/vector";
import { getAllProducts, getProductById } from "./products";
import {
  applyFilters,
  keywordSearch,
  type ProductFilters,
  type ScoredProduct,
  type SearchOptions,
  type VectorStore,
} from "./vector-shared";

const DEFAULT_K = 8;

/**
 * Cosine score below which the top hit is not a trustworthy answer.
 *
 * Calibrated against the live index: genuine matches score 0.73-0.86
 * ("cheesecake" → 0.798, "wagyu ribeye steak" → 0.862), while queries containing
 * vocabulary the catalog doesn't carry collapse to 0.65-0.70 — and at that level
 * the ranking is noise, not a weak signal (measured spread across the top 9 was
 * 0.004-0.02, and "desserts for a kids party" returned beef roasts).
 *
 * Without this floor, noise came back indistinguishable from a real match, so the
 * agent presented it confidently and recommendProducts' popular/lexical fallbacks
 * could never engage.
 */
const SIM_FLOOR = 0.70;

let index: Index | null = null;
function getIndex(): Index {
  // Reads UPSTASH_VECTOR_REST_URL + UPSTASH_VECTOR_REST_TOKEN from the environment.
  if (!index) index = new Index();
  return index;
}

/** Strip single quotes so a value can't break/inject the SQL-like filter string. */
function lit(value: string): string {
  return value.replace(/'/g, "");
}

/** Translate ProductFilters → Upstash metadata filter string. */
function buildFilter(f?: ProductFilters): string | undefined {
  if (!f) return undefined;
  const clauses: string[] = [];
  if (f.category) clauses.push(`category = '${lit(f.category)}'`);
  if (f.subcategory) clauses.push(`subcategory = '${lit(f.subcategory)}'`);
  if (f.minPrice !== undefined) clauses.push(`price >= ${f.minPrice}`);
  if (f.maxPrice !== undefined) clauses.push(`price <= ${f.maxPrice}`);
  if (f.inStockOnly) clauses.push(`inStock = true`);
  if (f.tags?.length) {
    clauses.push(`(${f.tags.map((t) => `tags CONTAINS '${lit(t)}'`).join(" OR ")})`);
  }
  return clauses.length ? clauses.join(" AND ") : undefined;
}

class UpstashVectorStore implements VectorStore {
  async search(query: string, opts: SearchOptions = {}): Promise<ScoredProduct[]> {
    const k = opts.k ?? DEFAULT_K;
    if (query.trim() === "") return [];

    const filter = buildFilter(opts.filters);
    const hits = await getIndex().query({
      data: query,
      topK: k,
      includeMetadata: true,
      ...(filter ? { filter } : {}),
    });

    const out: ScoredProduct[] = [];
    for (const hit of hits) {
      const product = getProductById(String(hit.id));
      if (product) out.push({ product, score: hit.score, method: "vector" });
    }

    // No confident semantic match → lexical fallback, mirroring the local store.
    // Callers see method:"keyword" and can tell the user the match is approximate
    // instead of presenting noise as an answer.
    if (out.length === 0 || out[0].score < SIM_FLOOR) {
      const candidates = getAllProducts().filter((p) => applyFilters(p, opts.filters));
      const lexical = keywordSearch(query, candidates, k);
      if (lexical.length > 0) {
        console.warn(
          `[vector-upstash] top score ${out[0]?.score.toFixed(3) ?? "n/a"} < ${SIM_FLOOR} for "${query}" — using keyword fallback`,
        );
        return lexical;
      }
      // No lexical overlap either (e.g. a query of only stopwords). Signal "no
      // match" so recommendProducts offers popular items rather than presenting
      // sub-floor noise as if it answered the question.
      return [];
    }

    return out;
  }
}

/** Singleton — construction is cheap (the Index client is created lazily). */
export const upstashVectorStore: VectorStore = new UpstashVectorStore();
