// Shared retrieval contracts + the lexical (keyword) half of hybrid search.
//
// WHY THIS FILE EXISTS: both vector stores need `keywordSearch` as their
// low-confidence fallback, but `vector.ts` imports the Upstash store to pick a
// singleton while `vector-upstash.ts` needs these types — importing the keyword
// helper across that boundary would make the type-only cycle a runtime one.
// Keeping the contracts and the lexical path here lets both stores depend on a
// leaf module instead of on each other.
import type { Product } from "../types";
import { getCategoryById } from "./products";

export interface ProductFilters {
  category?: string;
  /** Display subcategory, e.g. "Desserts", "Comfort Sides". */
  subcategory?: string;
  minPrice?: number;
  maxPrice?: number;
  inStockOnly?: boolean;
  tags?: string[];
}

export interface ScoredProduct {
  product: Product;
  score: number;
  /** "keyword" marks a low-confidence lexical result (no trustworthy semantic match). */
  method: "vector" | "keyword";
}

export interface SearchOptions {
  filters?: ProductFilters;
  k?: number;
}

export interface VectorStore {
  search(query: string, opts?: SearchOptions): Promise<ScoredProduct[]>;
}

const STOPWORDS = new Set([
  "a", "an", "and", "the", "for", "to", "of", "in", "on", "with", "me", "i",
  "my", "some", "something", "want", "need", "show", "find", "get", "looking",
  "is", "are", "best", "good", "please", "you", "your", "it", "that", "this",
]);

export function applyFilters(p: Product, f?: ProductFilters): boolean {
  if (!f) return true;
  if (f.category && p.category !== f.category) return false;
  if (f.subcategory && p.subcategory.toLowerCase() !== f.subcategory.toLowerCase()) return false;
  if (f.minPrice !== undefined && p.price < f.minPrice) return false;
  if (f.maxPrice !== undefined && p.price > f.maxPrice) return false;
  if (f.inStockOnly && !p.inStock) return false;
  if (f.tags?.length) {
    const tagset = new Set(p.tags.map((t) => t.toLowerCase()));
    if (!f.tags.some((t) => tagset.has(t.toLowerCase()))) return false;
  }
  return true;
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t));
}

/** Lexical fallback: term overlap, weighting name/tags/use-cases above prose. */
export function keywordSearch(query: string, candidates: Product[], k: number): ScoredProduct[] {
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
