/**
 * Phase 2 verification: run sample queries through the VectorStore and print
 * the top results. Run with: npm run test:search
 *
 * Asserts the architecture's headline example — "romantic dinner" should surface
 * filet / lobster / surf & turf — plus a few intent-based and filtered queries.
 */
import { vectorStore } from "../lib/db/vector";

const CASES: { query: string; expectSomeOf?: string[]; opts?: Parameters<typeof vectorStore.search>[1] }[] = [
  { query: "something for a romantic dinner", expectSomeOf: ["filet", "lobster", "surf"] },
  { query: "best steaks for a bbq party for a crowd", expectSomeOf: ["grill master", "bbq", "burger", "ribeye"] },
  { query: "quick healthy weeknight dinner", expectSomeOf: ["salmon", "chicken", "mahi"] },
  { query: "holiday feast for the family", expectSomeOf: ["holiday", "turkey", "prime rib"] },
  { query: "a corporate gift for clients", expectSomeOf: ["corporate", "gift"] },
  { query: "ribeye", opts: { filters: { category: "seafood" } } }, // filter should force seafood despite "ribeye"
];

async function main() {
  let failures = 0;
  for (const c of CASES) {
    const results = await vectorStore.search(c.query, { k: 5, ...c.opts });
    const names = results.map((r) => r.product.name);
    const method = results[0]?.method ?? "—";
    const filterNote = c.opts?.filters ? `  (filters: ${JSON.stringify(c.opts.filters)})` : "";
    console.log(`\nQ: "${c.query}"${filterNote}  [${method}]`);
    for (const r of results) console.log(`   ${r.score.toFixed(3)}  ${r.product.name}  <${r.product.category}>`);

    if (c.opts?.filters?.category) {
      const offCategory = results.filter((r) => r.product.category !== c.opts!.filters!.category);
      if (offCategory.length) {
        console.error(`   ❌ filter leak: ${offCategory.map((r) => r.product.name).join(", ")}`);
        failures++;
      }
    }
    if (c.expectSomeOf) {
      const hay = names.join(" | ").toLowerCase();
      const hit = c.expectSomeOf.some((kw) => hay.includes(kw));
      if (!hit) {
        console.error(`   ❌ expected one of [${c.expectSomeOf.join(", ")}] in top results`);
        failures++;
      } else {
        console.log(`   ✓ matched expectation`);
      }
    }
  }

  if (failures) {
    console.error(`\n❌ ${failures} search check(s) failed.`);
    process.exit(1);
  }
  console.log("\n✅ All search checks passed.");
}

main().catch((err) => {
  console.error("❌ Search test failed:", err);
  process.exit(1);
});
