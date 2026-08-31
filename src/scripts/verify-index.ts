/**
 * Verify the Upstash Vector index matches the catalog on disk.
 * Run with: npm run verify:index
 *
 * Fetches every product's indexed source text and compares it to
 * `productEmbeddingText(p)`. Catches the silent-drift failure mode in this
 * workflow: regenerate or edit the catalog, forget `npm run migrate:upstash`, and
 * retrieval keeps serving vectors built from the OLD text — with no error anywhere.
 * Exits non-zero if anything is missing or stale.
 */
import { join } from "node:path";
const loadEnvFile = (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile;
try { loadEnvFile?.(join(process.cwd(), ".env.local")); } catch { /* ignore */ }

async function main() {
  const { getAllProducts, productEmbeddingText } = await import("../lib/db/products");
  const url = process.env.UPSTASH_VECTOR_REST_URL!;
  const token = process.env.UPSTASH_VECTOR_REST_TOKEN!;
  const products = getAllProducts();
  const expected = new Map(products.map((p) => [p.id, productEmbeddingText(p)]));

  let checked = 0, missing: string[] = [], stale: string[] = [];
  const BATCH = 100;
  for (let i = 0; i < products.length; i += BATCH) {
    const ids = products.slice(i, i + BATCH).map((p) => p.id);
    const res = await fetch(`${url}/fetch`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ids, includeData: true }),
    }).then((r) => r.json() as Promise<{ result: ({ id: string; data?: string } | null)[] }>);

    res.result.forEach((v, j) => {
      const id = ids[j];
      if (!v) { missing.push(id); return; }
      checked++;
      if ((v.data ?? "") !== expected.get(v.id)) stale.push(v.id);
    });
  }

  console.log(`catalog products:      ${products.length}`);
  console.log(`present in index:      ${checked}`);
  console.log(`missing from index:    ${missing.length}${missing.length ? " → " + missing.slice(0, 5).join(", ") : ""}`);
  console.log(`indexed text STALE:    ${stale.length}${stale.length ? " → " + stale.slice(0, 8).join(", ") : ""}`);
  const info = await fetch(`${url}/info`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
  console.log(`index vectorCount:     ${info.result?.vectorCount} (pending ${info.result?.pendingVectorCount ?? 0})`);
  if (missing.length || stale.length) { console.error("\n❌ index does NOT match the catalog — re-run: npm run migrate:upstash"); process.exit(1); }
  console.log("\n✅ every catalog product is indexed with its current embedding text");
}
main().catch((e) => { console.error(e); process.exit(1); });
