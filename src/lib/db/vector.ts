// Vector store selection + the local in-memory implementation (semantic cosine
// search with a keyword/tag hybrid fallback).
//
// SCALABILITY: callers depend only on the VectorStore interface. To move to a
// different managed ANN vector DB (pgvector / Pinecone / Qdrant), add a new class
// implementing VectorStore and swap the exported `vectorStore`.
//
// The contracts and the lexical search path live in ./vector-shared so the hosted
// store can reuse them without an import cycle. Re-exported here so existing
// callers keep importing types from "@/lib/db/vector".
import { loadEmbeddings } from "./data";
import { embeddingProvider, type EmbeddingProvider } from "./embeddings";
import { getAllProducts } from "./products";
import { upstashVectorStore } from "./vector-upstash";
import { applyFilters, keywordSearch, type ScoredProduct, type SearchOptions, type VectorStore } from "./vector-shared";

export type { ProductFilters, ScoredProduct, SearchOptions, VectorStore } from "./vector-shared";

// Below this cosine score the semantic match is too weak to trust → fall back
// to keyword search so we never surface irrelevant products.
const SIM_THRESHOLD = 0.25;
const DEFAULT_K = 8;

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

class InMemoryVectorStore implements VectorStore {
  constructor(private readonly provider: EmbeddingProvider) {}

  async search(query: string, opts: SearchOptions = {}): Promise<ScoredProduct[]> {
    const k = opts.k ?? DEFAULT_K;
    const candidates = getAllProducts().filter((p) => applyFilters(p, opts.filters));
    if (candidates.length === 0 || query.trim() === "") return [];

    const embeddings = loadEmbeddings();
    if (embeddings) {
      try {
        const [queryVec] = await this.provider.embed([query]);
        const scored: ScoredProduct[] = [];
        for (const p of candidates) {
          const vec = embeddings.vectors[p.id];
          if (!vec) continue;
          scored.push({ product: p, score: dot(queryVec, vec), method: "vector" });
        }
        scored.sort((a, b) => b.score - a.score);
        // Trust the semantic results only if the top match clears the threshold;
        // otherwise the query is off-distribution → use the lexical fallback.
        if (scored.length > 0 && scored[0].score >= SIM_THRESHOLD) {
          return scored.filter((s) => s.score >= SIM_THRESHOLD).slice(0, k);
        }
      } catch (err) {
        // Embedding the query failed (e.g. the local model couldn't load in a
        // constrained serverless runtime). Degrade gracefully to keyword search
        // rather than failing the request — product vectors stay unused this call.
        console.warn("[vector] query embedding failed; falling back to keyword search:", err);
      }
    }

    return keywordSearch(query, candidates, k);
  }
}

/**
 * Process-wide singleton — the production swap point.
 * If Upstash Vector is configured (env present), use the hosted ANN store; else
 * fall back to the local in-memory MiniLM store (zero-setup local dev).
 */
export const vectorStore: VectorStore = process.env.UPSTASH_VECTOR_REST_URL
  ? upstashVectorStore
  : new InMemoryVectorStore(embeddingProvider);
