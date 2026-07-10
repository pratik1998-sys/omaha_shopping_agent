// Low-level data loaders for the JSON catalog + precomputed embeddings.
// File-read (not import) so a missing embeddings.json degrades gracefully to
// keyword search instead of breaking the build, and so scripts + the Next
// server runtime share one code path. Results are cached per process.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Category, Product } from "../types";

const root = process.cwd();
const dataDir = join(root, "src", "data");

export interface EmbeddingsFile {
  model: string;
  providerId: string;
  dimensions: number;
  normalized: boolean;
  /** productId → embedding vector */
  vectors: Record<string, number[]>;
}

let productsCache: Product[] | null = null;
let categoriesCache: Category[] | null = null;
let embeddingsCache: EmbeddingsFile | null | undefined; // undefined = not attempted

export function loadProducts(): Product[] {
  if (!productsCache) {
    const curated = JSON.parse(readFileSync(join(dataDir, "products.json"), "utf8")) as Product[];
    // Additive scale: append generated SKUs if present (Phase 8c). Absent → 56 curated only.
    let generated: Product[] = [];
    try {
      generated = JSON.parse(readFileSync(join(dataDir, "products.generated.json"), "utf8")) as Product[];
    } catch {
      generated = [];
    }
    productsCache = [...curated, ...generated];
  }
  return productsCache;
}

export function loadCategories(): Category[] {
  if (!categoriesCache) {
    categoriesCache = JSON.parse(readFileSync(join(dataDir, "categories.json"), "utf8")) as Category[];
  }
  return categoriesCache;
}

/** Returns null if embeddings.json is absent/unreadable (pre-seed) — callers fall back to keyword search. */
export function loadEmbeddings(): EmbeddingsFile | null {
  if (embeddingsCache === undefined) {
    try {
      embeddingsCache = JSON.parse(
        readFileSync(join(dataDir, "embeddings.json"), "utf8"),
      ) as EmbeddingsFile;
    } catch {
      embeddingsCache = null;
    }
  }
  return embeddingsCache;
}
