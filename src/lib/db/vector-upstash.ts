// Hosted vector search via Upstash Vector (production swap for InMemoryVectorStore).
//
// Upstash embeds text server-side (index created with a built-in embedding model),
// so we send the raw query as `data` — no local model, no native deps, works on
// Vercel serverless. The catalog stays the record store; we hydrate full products
// from products.ts by id. Selected in vector.ts when UPSTASH_VECTOR_REST_URL is set.
import { Index } from "@upstash/vector";
import { getProductById } from "./products";
import type { ProductFilters, ScoredProduct, SearchOptions, VectorStore } from "./vector";

const DEFAULT_K = 8;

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
    return out;
  }
}

/** Singleton — construction is cheap (the Index client is created lazily). */
export const upstashVectorStore: VectorStore = new UpstashVectorStore();
