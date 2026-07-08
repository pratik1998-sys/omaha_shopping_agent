// VectorStore interface + in-memory implementation (semantic cosine search with
// a keyword/tag hybrid fallback).
//
// SCALABILITY: callers depend only on the VectorStore interface. To move to a
// managed ANN vector DB (pgvector / Pinecone / Qdrant) in production, add a new
// class implementing VectorStore and swap the exported `vectorStore`. The
// keyword path here is the lexical half of the hybrid search a production
// reranker would build on. See DEVELOPMENT_TRACKER decisions log.
import type { Product } from "../types";
import { loadEmbeddings } from "./data";
import { embeddingProvider, type EmbeddingProvider } from "./embeddings";
import { getAllProducts, getCategoryById } from "./products";
import { upstashVectorStore } from "./vector-upstash";

export interface ProductFilters {
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  tags?: string[];
}

export interface ScoredProduct {
  product: Product;
  score: number;
  method: "vector" | "keyword";
}

export interface SearchOptions {
  filters?: ProductFilters;
  k?: number;
}

export interface VectorStore {
  search(query: string, opts?: SearchOptions): Promise<ScoredProduct[]>;
}

// Below this cosine score the semantic match is too weak to trust → fall back
// to keyword search so we never surface irrelevant products.
const SIM_THRESHOLD = 0.25;
const DEFAULT_K = 8;

const STOPWORDS = new Set([
  "a", "an", "and", "the", "for", "to", "of", "in", "on", "with", "me", "i",
  "my", "some", "something", "want", "need", "show", "find", "get", "looking",
  "is", "are", "best", "good", "please", "you", "your", "it", "that", "this",
]);

function applyFilters(p: Product, f?: ProductFilters): boolean {
  if (!f) return true;
  if (f.category && p.category !== f.category) return false;
  if (f.minPrice !== undefined && p.price < f.minPrice) return false;
  if (f.maxPrice !== undefined && p.price > f.maxPrice) return false;
  if (f.inStockOnly && !p.inStock) return false;
  if (f.tags?.length) {
    const tagset = new Set(p.tags.map((t) => t.toLowerCase()));
    if (!f.tags.some((t) => tagset.has(t.toLowerCase()))) return false;
  }
  return true;
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

/** Lexical fallback: term overlap, weighting name/tags/use-cases above prose. */
function keywordSearch(query: string, candidates: Product[], k: number): ScoredProduct[] {
  const terms = tokenize(query);
  if (terms.length === 0) return [];
  const scored: ScoredProduct[] = [];
  for (const p of candidates) {
    const categoryName = getCategoryById(p.category)?.name ?? p.category;
    const strong = ` ${p.name} ${p.tags.join(" ")} ${p.useCases.join(" ")} ${p.subcategory} ${categoryName} `.toLowerCase();
    const weak = ` ${p.description} ${p.longDescription} `.toLowerCase();
    let score = 0;
    for (const t of terms) {
      if (strong.includes(t)) score += 2;
      else if (weak.includes(t)) score += 1;
    }
    if (score > 0) scored.push({ product: p, score, method: "keyword" });
  }
  return scored
    .sort((a, b) => b.score - a.score || b.product.rating - a.product.rating)
    .slice(0, k);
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
