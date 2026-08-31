/**
 * Phase 2 verification: run sample queries through the VectorStore and print
 * the top results. Run with: npm run test:search
 *
 * Asserts the architecture's headline example — "romantic dinner" should surface
 * filet / lobster / surf & turf — plus a few intent-based and filtered queries.
 */
import { join } from "node:path";
import type { SearchOptions } from "../lib/db/vector";

// Load .env.local BEFORE importing vector.ts — the store (Upstash vs local) is
// selected at module-eval time from UPSTASH_VECTOR_REST_URL, so env must be set first.
const loadEnvFile = (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile;
try {
  loadEnvFile?.(join(process.cwd(), ".env.local"));
} catch {
  /* fall back to local in-memory store */
}

const CASES: { query: string; expectSomeOf?: string[]; opts?: SearchOptions }[] = [
  { query: "something for a romantic dinner", expectSomeOf: ["filet", "lobster", "surf"] },
  { query: "best steaks for a bbq party for a crowd", expectSomeOf: ["grill master", "bbq", "burger", "ribeye"] },
  { query: "quick healthy weeknight dinner", expectSomeOf: ["salmon", "chicken", "mahi"] },
  { query: "holiday feast for the family", expectSomeOf: ["holiday", "turkey", "prime rib"] },
  { query: "a corporate gift for clients", expectSomeOf: ["corporate", "gift"] },
  { query: "ribeye", opts: { filters: { category: "seafood" } } }, // filter should force seafood despite "ribeye"
  // Regression guards: these worked before the occasion-vocabulary work and must
  // still work after it (enrichment must not dilute precise product queries).
  { query: "cheesecake", expectSomeOf: ["cheesecake"] },
  { query: "wagyu ribeye steak", expectSomeOf: ["wagyu"] },
  { query: "lobster tails", expectSomeOf: ["lobster"] },
];

/**
 * Occasion / audience queries — the failure class this suite was added for.
 *
 * These run through `recommendProducts` (not the raw store) because the fix spans
 * retrieval AND ranking: the vocabulary lives in the catalog, but the variety caps
 * live in recommend.ts. Assertions are STRUCTURAL rather than name-matching,
 * because the bug was never "wrong product" — it was a result set that collapsed
 * into one variant family, or inverted into an unrelated category entirely.
 */
const OCCASION_CASES: {
  label: string;
  query: string;
  minFamilies: number;
  minCategories: number;
  /** At least one result must be in one of these "category/subcategory" buckets. */
  expectBucket?: string[];
  /** No result may fall in these buckets. */
  forbidCategory?: string[];
}[] = [
  {
    label: "verbatim user query (children's gathering)",
    query:
      "I have a children gathering at my home in the evening between the age 10-19 years. what all do you have in the catalog to serve them",
    minFamilies: 5,
    minCategories: 2,
  },
  {
    label: "kid-friendly party food",
    query: "kid-friendly party food for teenagers",
    minFamilies: 5,
    minCategories: 2,
  },
  {
    // Previously returned 9 beef roasts — the query's own category was inverted.
    label: "desserts for a kids party (category must not invert)",
    query: "desserts for a kids party",
    minFamilies: 3,
    minCategories: 1,
    expectBucket: ["sides/Desserts"],
    forbidCategory: ["beef", "pork", "seafood", "poultry"],
  },
  {
    label: "snacks for a group of kids",
    query: "snack sides and finger food for a group of kids",
    minFamilies: 4,
    minCategories: 1,
  },
];

async function main() {
  // Dynamic import so the store selection reads env loaded above.
  const { vectorStore } = await import("../lib/db/vector");
  console.log(`Store: ${process.env.UPSTASH_VECTOR_REST_URL ? "Upstash Vector (hosted)" : "in-memory MiniLM (local)"}`);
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

  // --- Occasion / audience queries + result diversity ------------------------
  const { recommendProducts } = await import("../lib/agent/recommend");
  const { productFamily } = await import("../lib/db/products");
  const MAX_PER_FAMILY = 2; // mirrors recommend.ts

  console.log("\n=== Occasion queries (via recommendProducts) ===");
  for (const c of OCCASION_CASES) {
    const recs = await recommendProducts(c.query, { limit: 9 });
    // The injected marketing item is chosen for merchandising, not relevance, so
    // it is excluded from the relevance/diversity assertions below.
    const organic = recs.filter((r) => r.reason !== "marketing");
    const families = new Set(organic.map((r) => productFamily(r.product)));
    const categories = new Set(organic.map((r) => r.product.category));
    const buckets = organic.map((r) => `${r.product.category}/${r.product.subcategory}`);

    console.log(`\nQ: "${c.query.slice(0, 72)}${c.query.length > 72 ? "…" : ""}"`);
    console.log(`   ${c.label}`);
    for (const r of organic) console.log(`   ${r.score.toFixed(3)}  [${r.reason}] ${r.product.name}  <${r.product.category}/${r.product.subcategory}>`);
    console.log(`   → ${families.size} families, ${categories.size} categories`);

    if (families.size < c.minFamilies) {
      console.error(`   ❌ expected ≥${c.minFamilies} distinct families, got ${families.size}`);
      failures++;
    }
    if (categories.size < c.minCategories) {
      console.error(`   ❌ expected ≥${c.minCategories} distinct categories, got ${categories.size}`);
      failures++;
    }
    if (c.expectBucket && !c.expectBucket.some((b) => buckets.includes(b))) {
      console.error(`   ❌ expected at least one result in [${c.expectBucket.join(", ")}], got [${[...new Set(buckets)].join(", ")}]`);
      failures++;
    }
    if (c.forbidCategory) {
      const leaked = organic.filter((r) => c.forbidCategory!.includes(r.product.category));
      if (leaked.length) {
        console.error(`   ❌ unrelated category leaked in: ${leaked.map((r) => `${r.product.name} <${r.product.category}>`).join(", ")}`);
        failures++;
      }
    }
    // Variety cap: no base item may occupy more than MAX_PER_FAMILY slots.
    const perFamily = new Map<string, number>();
    for (const r of organic) {
      const f = productFamily(r.product);
      perFamily.set(f, (perFamily.get(f) ?? 0) + 1);
    }
    const flooded = [...perFamily.entries()].filter(([, n]) => n > MAX_PER_FAMILY);
    if (flooded.length) {
      console.error(`   ❌ family flooding: ${flooded.map(([f, n]) => `${f} ×${n}`).join(", ")} (cap ${MAX_PER_FAMILY})`);
      failures++;
    }
    if (!flooded.length && families.size >= c.minFamilies && categories.size >= c.minCategories) {
      console.log(`   ✓ diverse and on-topic`);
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
