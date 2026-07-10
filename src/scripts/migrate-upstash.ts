/**
 * Migrate the product catalog into Upstash Vector. Run with:
 *   npm run migrate:upstash            (upsert all products)
 *   npm run migrate:upstash -- --reset (clear the index first)
 *
 * Upstash embeds the text server-side (index must be created with a built-in
 * embedding model), so we upsert `data` (text) + filterable `metadata`.
 */
import { join } from "node:path";
import { Index } from "@upstash/vector";
import { getAllProducts, productEmbeddingText } from "../lib/db/products";

const loadEnvFile = (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile;
try {
  loadEnvFile?.(join(process.cwd(), ".env.local"));
} catch {
  /* env may be provided by the shell */
}

async function main() {
  if (!process.env.UPSTASH_VECTOR_REST_URL || !process.env.UPSTASH_VECTOR_REST_TOKEN) {
    throw new Error(
      "UPSTASH_VECTOR_REST_URL / UPSTASH_VECTOR_REST_TOKEN not set. Create a free Upstash Vector index (with a built-in embedding model) and add them to .env.local.",
    );
  }

  const index = new Index();

  if (process.argv.includes("--reset")) {
    console.log("Resetting index…");
    await index.reset();
  }

  const products = getAllProducts();
  const vectors = products.map((p) => ({
    id: p.id,
    data: productEmbeddingText(p),
    metadata: {
      name: p.name,
      category: p.category,
      subcategory: p.subcategory,
      price: p.price,
      inStock: p.inStock,
      isMarketingFeatured: p.isMarketingFeatured,
      isBestseller: p.isBestseller,
      rating: p.rating,
      tags: p.tags,
    },
  }));

  console.log(`Upserting ${vectors.length} products (Upstash embeds each server-side)…`);
  const BATCH = 50;
  for (let i = 0; i < vectors.length; i += BATCH) {
    const batch = vectors.slice(i, i + BATCH);
    await index.upsert(batch);
    console.log(`  ${Math.min(i + BATCH, vectors.length)}/${vectors.length}`);
    if (i + BATCH < vectors.length) await new Promise((r) => setTimeout(r, 150)); // gentle pacing
  }

  const info = await index.info();
  console.log(`✅ Done. Index vector count: ${info.vectorCount} (pending: ${info.pendingVectorCount ?? 0})`);
}

main().catch((err) => {
  console.error("❌ migrate:upstash failed:", err);
  process.exit(1);
});
