/**
 * Retrieval benchmark at scale — run a spread of queries through the active
 * VectorStore and report per-query latency + top hits, then avg/p50/p95.
 * Run with: npm run bench:search  (loads .env.local → uses Upstash if configured)
 */
import { join } from "node:path";

const loadEnvFile = (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile;
try {
  loadEnvFile?.(join(process.cwd(), ".env.local"));
} catch {
  /* falls back to local in-memory store */
}

const QUERIES = [
  "something for a romantic dinner",
  "best steaks for a bbq party for a crowd",
  "quick healthy weeknight dinner",
  "holiday feast for the family",
  "a corporate gift for clients",
  "wagyu steak",
  "premium seafood for a celebration",
  "budget-friendly everyday chicken",
  "surf and turf for two",
  "smoked ribs for game day",
  "dessert for a dinner party",
  "grass-fed steaks",
  "breakfast bacon and sausage",
  "gift box for a steak lover",
  "shrimp appetizer for a party",
];

function pctl(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function main() {
  const { vectorStore } = await import("../lib/db/vector");
  const { getAllProducts } = await import("../lib/db/products");
  console.log(`Store: ${process.env.UPSTASH_VECTOR_REST_URL ? "Upstash Vector (hosted)" : "in-memory MiniLM (local)"}`);
  console.log(`Catalog size: ${getAllProducts().length} products\n`);

  // Warm-up (model/connection) — excluded from stats.
  await vectorStore.search("steak", { k: 5 });

  const latencies: number[] = [];
  for (const q of QUERIES) {
    const t0 = Date.now();
    const results = await vectorStore.search(q, { k: 5 });
    const ms = Date.now() - t0;
    latencies.push(ms);
    const top = results.slice(0, 3).map((r) => r.product.name).join(", ");
    console.log(`${String(ms).padStart(5)} ms  "${q}"\n            → ${top || "(no results)"}`);
  }

  const sorted = [...latencies].sort((a, b) => a - b);
  const avg = Math.round(latencies.reduce((s, x) => s + x, 0) / latencies.length);
  console.log(`\n${QUERIES.length} queries | avg ${avg} ms | p50 ${pctl(sorted, 50)} ms | p95 ${pctl(sorted, 95)} ms | min ${sorted[0]} ms | max ${sorted[sorted.length - 1]} ms`);
}

main().catch((err) => {
  console.error("❌ bench:search failed:", err);
  process.exit(1);
});
