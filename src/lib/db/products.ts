// Catalog accessors over the mock data. Pure reads; no embedding logic here.
import type { Category, Product } from "../types";
import { loadCategories, loadProducts } from "./data";

export function getAllProducts(): Product[] {
  return loadProducts();
}

export function getProductById(id: string): Product | undefined {
  return loadProducts().find((p) => p.id === id);
}

export function getProductsByIds(ids: string[]): Product[] {
  const byId = new Map(loadProducts().map((p) => [p.id, p]));
  return ids.map((id) => byId.get(id)).filter((p): p is Product => Boolean(p));
}

export function getProductsByCategory(categoryId: string): Product[] {
  return loadProducts().filter((p) => p.category === categoryId);
}

export function getCategories(): Category[] {
  return loadCategories();
}

export function getCategoryById(id: string): Category | undefined {
  return loadCategories().find((c) => c.id === id);
}

/** Popularity score used for ranking and "popular" fallbacks. */
function popularityScore(p: Product): number {
  return (p.isBestseller ? 1_000_000 : 0) + p.rating * 1000 + Math.log10(p.reviewsCount + 1);
}

/** Popular products, used as the graceful fallback when search finds nothing. */
export function getPopular(limit = 6): Product[] {
  return [...loadProducts()]
    .filter((p) => p.inStock)
    .sort((a, b) => popularityScore(b) - popularityScore(a))
    .slice(0, limit);
}

export interface MarketingContext {
  category?: string;
  tags?: string[];
}

/**
 * Marketing-featured products, ordered by relevance to the current context
 * (matching category/tags first). Used by the agent to inject 1-2 promo items.
 */
export function getMarketingPool(context: MarketingContext = {}): Product[] {
  const featured = loadProducts().filter((p) => p.isMarketingFeatured && p.inStock);
  const ctxTags = new Set((context.tags ?? []).map((t) => t.toLowerCase()));
  const relevance = (p: Product): number => {
    let score = 0;
    if (context.category && p.category === context.category) score += 2;
    if (ctxTags.size) {
      for (const t of p.tags) if (ctxTags.has(t.toLowerCase())) score += 1;
    }
    return score;
  };
  return featured.sort((a, b) => relevance(b) - relevance(a) || popularityScore(b) - popularityScore(a));
}

/**
 * The text embedded for semantic search. Combines the fields that carry meaning
 * about what a product is and when you'd want it (per architecture "Embedding
 * Strategy"). Used by the seed script.
 */
export function productEmbeddingText(p: Product): string {
  const category = getCategoryById(p.category)?.name ?? p.category;
  return [
    p.name,
    `${category} ${p.subcategory}`,
    p.description,
    p.tags.join(" "),
    p.useCases.join(" "),
  ].join("\n");
}
