/**
 * Precompute product embeddings → src/data/embeddings.json.
 * Run with: npm run seed
 *
 * Uses the same EmbeddingProvider the runtime query path uses, so product and
 * query vectors live in the same space. Re-run whenever products.json or the
 * embedding provider changes.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { EmbeddingsFile } from "../lib/db/data";
import { embeddingProvider } from "../lib/db/embeddings";
import { getAllProducts, productEmbeddingText } from "../lib/db/products";

async function main() {
  const products = getAllProducts();
  console.log(`Embedding ${products.length} products with ${embeddingProvider.model}…`);
  console.time("embed");
  const vectors = await embeddingProvider.embed(products.map(productEmbeddingText));
  console.timeEnd("embed");

  if (vectors.length !== products.length) {
    throw new Error(`Expected ${products.length} vectors, got ${vectors.length}`);
  }
  const dim = vectors[0]?.length ?? 0;
  if (dim !== embeddingProvider.dimensions) {
    throw new Error(`Expected ${embeddingProvider.dimensions}-dim vectors, got ${dim}`);
  }

  const out: EmbeddingsFile = {
    model: embeddingProvider.model,
    providerId: embeddingProvider.id,
    dimensions: embeddingProvider.dimensions,
    normalized: true,
    vectors: Object.fromEntries(products.map((p, i) => [p.id, vectors[i]])),
  };

  const path = join(process.cwd(), "src", "data", "embeddings.json");
  writeFileSync(path, JSON.stringify(out));
  console.log(`✅ Wrote ${products.length} vectors (${dim}-dim) → ${path}`);
}

main().catch((err) => {
  console.error("❌ Seed failed:", err);
  process.exit(1);
});
