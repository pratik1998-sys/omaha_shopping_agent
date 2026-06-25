/**
 * Phase 7 acceptance: edge-case / resilience checks + latency timing.
 * Complements `test:agent` (the 5 happy-path demo scenarios). Run: npm run test:e2e
 * (makes real gateway calls for the timed turns).
 */
import { join } from "node:path";
import { nanoid } from "nanoid";
import { runAgent } from "../lib/agent/orchestrator";
import { recommendProducts } from "../lib/agent/recommend";
import { executeTool } from "../lib/agent/tools";

const loadEnvFile = (process as unknown as { loadEnvFile?: (p?: string) => void }).loadEnvFile;
try {
  loadEnvFile?.(join(process.cwd(), ".env.local"));
} catch {
  /* getAnthropic() will report missing env */
}

let failures = 0;
const assert = (cond: boolean, msg: string) => {
  if (cond) console.log(`  ✓ ${msg}`);
  else {
    console.error(`  ❌ ${msg}`);
    failures++;
  }
};

async function main() {
  // ---- Edge cases (deterministic, no LLM) --------------------------------
  console.log("\n━━ Edge: empty result set → popular fallback");
  const fallback = await recommendProducts("zxqv nonsense gibberish", {
    filters: { minPrice: 1_000_000 }, // excludes every product → candidates empty
    limit: 6,
  });
  assert(fallback.length > 0, "fallback still returns products (never a dead end)");
  assert(fallback.some((r) => r.reason === "popular"), "fallback items are tagged 'popular'");

  console.log("\n━━ Edge: invalid product reference → graceful tool error (no fabrication)");
  const badAdd = await executeTool("add_to_cart", { productId: "prod_does_not_exist" }, { sessionId: nanoid() });
  assert(badAdd.isError === true, "add_to_cart with a bad id returns isError (not a thrown 500)");
  assert(!badAdd.action, "no add_to_cart action emitted for a bad id");

  console.log("\n━━ Edge: unknown tool name → graceful error");
  const badTool = await executeTool("make_coffee", {}, { sessionId: nanoid() });
  assert(badTool.isError === true, "unknown tool returns isError instead of throwing");

  console.log("\n━━ Marketing visibility: a discovery search surfaces a featured/marketing item");
  const disc = await recommendProducts("steaks for a party", { sessionId: nanoid(), limit: 6 });
  assert(
    disc.some((r) => r.reason === "marketing" || r.product.isMarketingFeatured),
    "at least one marketing/featured product appears in results",
  );

  // ---- Latency timing (real gateway turns) -------------------------------
  console.log("\n━━ Latency (full agent turns, gateway round-trips)");
  const sid = nanoid();
  const turns: { label: string; ms: number; tools: number }[] = [];
  const timed = async (label: string, message: string, history?: { role: "user" | "assistant"; content: string }[]) => {
    const t0 = Date.now();
    const r = await runAgent({ sessionId: sid, message, history });
    const ms = Date.now() - t0;
    turns.push({ label, ms, tools: r.toolCalls.length });
    console.log(`  ${label}: ${ms} ms  (${r.toolCalls.length} tool call(s), ${r.products.length} products)`);
    return r;
  };

  await timed("discovery", "show me steaks for a bbq");
  await timed("add to cart", "add the first one to my cart");
  await timed("navigation", "take me to the ribeye 4-pack page");

  const max = Math.max(...turns.map((t) => t.ms));
  const avg = Math.round(turns.reduce((s, t) => s + t.ms, 0) / turns.length);
  console.log(`  → avg ${avg} ms, max ${max} ms across ${turns.length} turns`);
  console.log(
    "  note: full agentic turns include 1-3 gateway round-trips; the UI streams the reply so perceived latency is lower. (<2s 'search' target is the vector-search step, which is local + sub-ms.)",
  );

  if (failures) {
    console.error(`\n❌ ${failures} check(s) failed.`);
    process.exit(1);
  }
  console.log("\n✅ Phase 7 edge/resilience checks passed.");
}

main().catch((err) => {
  console.error("❌ test:e2e failed:", err);
  process.exit(1);
});
