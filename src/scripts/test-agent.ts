/**
 * Phase 3 verification: drive the agent end-to-end through the architecture's
 * demo scenarios. Run with: npm run test:agent  (makes real gateway calls)
 */
import { join } from "node:path";
import { nanoid } from "nanoid";
import { runAgent, type AgentResult } from "../lib/agent/orchestrator";
import { recommendProducts } from "../lib/agent/recommend";
import { getProductsByCategory } from "../lib/db/products";
import { sessionStore } from "../lib/db/session";

const loadEnvFile = (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile;
try {
  loadEnvFile?.(join(process.cwd(), ".env.local"));
} catch {
  /* getAnthropic() will report missing env */
}

function show(label: string, r: AgentResult) {
  console.log(`\n━━ ${label}`);
  console.log(`agent> ${r.responseText}`);
  if (r.products.length) console.log(`  products: ${r.products.map((p) => `${p.name} ($${p.price})`).join(", ")}`);
  if (r.action) console.log(`  action: ${r.action.type} ${JSON.stringify(r.action.payload)}`);
  console.log(`  tools: ${r.toolCalls.map((t) => t.name).join(" → ") || "(none)"}`);
  console.log(`  suggestions: ${r.suggestions.join(" | ")}`);
}

async function main() {
  let failures = 0;
  const assert = (cond: boolean, msg: string) => {
    if (!cond) {
      console.error(`  ❌ ${msg}`);
      failures++;
    }
  };

  // Scenario 1 — product discovery + add to cart (shared session)
  const s1 = nanoid();
  const r1 = await runAgent({ sessionId: s1, message: "I'm planning a BBQ for 10 people this weekend" });
  show("S1.1 BBQ discovery", r1);
  assert(r1.responseText.length > 0, "expected a response");
  assert(r1.toolCalls.some((t) => t.name === "search_products"), "expected search_products");
  assert(r1.products.length > 0, "expected product cards");

  const r2 = await runAgent({
    sessionId: s1,
    message: "Add the Grill Master Collection to my cart",
    history: [
      { role: "user", content: "I'm planning a BBQ for 10 people this weekend" },
      { role: "assistant", content: r1.responseText },
    ],
  });
  show("S1.2 add to cart", r2);
  assert(r2.toolCalls.some((t) => t.name === "add_to_cart"), "expected add_to_cart");
  assert(r2.action?.type === "add_to_cart", "expected add_to_cart action");

  // Scenario 2 — personalization: seafood → steak → expect surf & turf awareness
  const s2 = nanoid();
  await runAgent({ sessionId: s2, message: "show me some lobster and seafood" });
  const r3 = await runAgent({ sessionId: s2, message: "now show me some steaks" });
  show("S2 personalization (seafood→steak)", r3);
  assert(r3.products.length > 0, "expected steak products");

  // Scenario 3 — navigation + checkout
  const r4 = await runAgent({ sessionId: s1, message: "take me to the ribeye 4-pack page" });
  show("S3.1 navigate to product", r4);
  assert(r4.action?.type === "navigate", "expected navigate action");

  const r5 = await runAgent({ sessionId: s1, message: "I'm ready to checkout" });
  show("S3.2 checkout", r5);
  assert(r5.action?.type === "checkout", "expected checkout action");

  // Grounding — nonsense query should not fabricate
  const r6 = await runAgent({ sessionId: nanoid(), message: "do you sell live unicorns?" });
  show("S4 grounding (no fabrication)", r6);
  assert(r6.responseText.length > 0, "expected a graceful response");

  // Scenario 5 — personalization reason (deterministic, LLM-free): after a
  // seafood search, re-searching within seafood should mark results "personalized".
  const ps = nanoid();
  const seafoodIds = getProductsByCategory("seafood").slice(0, 5).map((p) => p.id);
  sessionStore.recordSearch(ps, { query: "seafood", resultsShown: seafoodIds, resultsClicked: [], addedToCart: [] });
  const recs = await recommendProducts("lobster and shrimp", { sessionId: ps, limit: 6 });
  const reasons = recs.reduce<Record<string, number>>((m, r) => ({ ...m, [r.reason]: (m[r.reason] ?? 0) + 1 }), {});
  const marketingInjected = recs.some((r) => r.reason === "marketing");
  console.log("\n━━ S5 personalization + marketing (engine)");
  console.log(`  reasons: ${JSON.stringify(reasons)}`);
  console.log(`  cards: ${recs.map((r) => `${r.product.name}[${r.reason}]`).join(", ")}`);
  assert(recs.some((r) => r.reason === "personalized"), "expected at least one 'personalized' result after seafood history");
  assert(marketingInjected, "expected a 'marketing' item injected into results");

  // Scenario 6 — occasion query the agent used to fail: it must translate the
  // occasion into food vocabulary and fan out several searches (one per course)
  // rather than passing the raw sentence through as one query.
  const s6 = nanoid();
  const r7 = await runAgent({
    sessionId: s6,
    message:
      "I have a children gathering at my home in the evening between the age 10-19 years. what all do you have in the catalog to serve them",
  });
  show("S6 occasion query (children's gathering)", r7);
  const searchCalls = r7.toolCalls.filter((t) => t.name === "search_products");
  const categories = new Set(r7.products.map((p) => p.category));
  console.log(`  searches: ${searchCalls.length} · categories: ${[...categories].join(", ")}`);
  assert(searchCalls.length >= 2, `expected ≥2 search_products calls (multi-course fan-out), got ${searchCalls.length}`);
  assert(r7.products.length >= 5, `expected ≥5 products for a "what should I serve" question, got ${r7.products.length}`);
  assert(categories.size >= 2, `expected products from ≥2 categories, got ${categories.size}`);

  if (failures) {
    console.error(`\n❌ ${failures} assertion(s) failed.`);
    process.exit(1);
  }
  console.log("\n✅ Agent end-to-end checks passed.");
}

main().catch((err) => {
  console.error("❌ Agent test failed:", err);
  process.exit(1);
});
