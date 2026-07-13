/**
 * Unit test for orderProductsByMention — verifies the product grid is re-ordered
 * to follow the order the agent names products in its reply. Pure + deterministic
 * (no LLM, no network, no env). Run with: npm run test:order
 */
import type { Product } from "../lib/types";
import { orderProductsByMention } from "../lib/agent/order";

// The helper only reads id + name, so keep fixtures minimal.
const mk = (id: string, name: string): Product => ({ id, name }) as unknown as Product;

let failures = 0;
function check(label: string, gotIds: string[], wantIds: string[]) {
  const ok = gotIds.length === wantIds.length && gotIds.every((v, i) => v === wantIds[i]);
  if (ok) {
    console.log(`   ✓ ${label}`);
  } else {
    console.error(`   ❌ ${label}\n       got:  [${gotIds.join(", ")}]\n       want: [${wantIds.join(", ")}]`);
    failures++;
  }
}

const ids = (ps: Product[]) => ps.map((p) => p.id);

// 1. The reported bachelor-party case: grid came back dessert-first / steak-last;
//    reply names mains first, desserts last → cards should follow the prose.
{
  const grid = [
    mk("dessert1", "Classic Tiramisu 8-Pack"),
    mk("dessert2", "Classic Cheesecake 8-Pack"),
    mk("side1", "Steakhouse Burgers 12-Pack"),
    mk("main1", "Grill Master Collection"),
    mk("main2", "Ribeye Steak 8-Pack"),
  ];
  const reply =
    "For the main course, the Grill Master Collection is a fantastic all-in-one option, or go with the " +
    "Ribeye Steak 8-Pack. The Steakhouse Burgers 12-Pack is also a crowd-pleaser. For dessert, the " +
    "Classic Tiramisu 8-Pack or Classic Cheesecake 8-Pack would be a perfect finish.";
  check("mains lead, desserts trail (matches prose)", ids(orderProductsByMention(grid, reply)), [
    "main1",
    "main2",
    "side1",
    "dessert1",
    "dessert2",
  ]);
}

// 2. Distinctive middle-token anchor: reply drops "Classic" and the pack size,
//    naming only "Tiramisu" / "Cheesecake" — still matched via their unique token.
{
  const grid = [
    mk("cheese", "Classic Cheesecake 8-Pack"),
    mk("tira", "Classic Tiramisu 8-Pack"),
  ];
  const reply = "End the night with Tiramisu, or a Cheesecake if you prefer.";
  check("anchors on unique tokens (Tiramisu before Cheesecake)", ids(orderProductsByMention(grid, reply)), [
    "tira",
    "cheese",
  ]);
}

// 3. Un-named products keep their original relative order, after named ones.
{
  const grid = [
    mk("unnamed1", "Filet Mignon 4-Pack"),
    mk("named", "Grill Master Collection"),
    mk("unnamed2", "Bacon-Wrapped Scallops"),
  ];
  const reply = "The Grill Master Collection is a great centerpiece.";
  check("named floats up; un-named keep order", ids(orderProductsByMention(grid, reply)), [
    "named",
    "unnamed1",
    "unnamed2",
  ]);
}

// 4. Ambiguous shared token never mis-orders: two ribeyes, reply says only "steaks"
//    generically → neither anchors, original order preserved.
{
  const grid = [
    mk("rib1", "Ribeye Steak 4-Pack"),
    mk("rib2", "Ribeye Steak 8-Pack"),
  ];
  const reply = "These steaks are all excellent for a group.";
  check("shared token doesn't reorder ambiguous items", ids(orderProductsByMention(grid, reply)), ["rib1", "rib2"]);
}

// 5. Empty / whitespace reply → unchanged.
{
  const grid = [mk("a", "Alpha Pack"), mk("b", "Beta Pack")];
  check("empty reply returns input unchanged", ids(orderProductsByMention(grid, "   ")), ["a", "b"]);
}

if (failures) {
  console.error(`\n❌ ${failures} order check(s) failed.`);
  process.exit(1);
}
console.log("\n✅ All order checks passed.");
