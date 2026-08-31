/**
 * Generate a large, realistic catalog to stress-test the agent + vector DB.
 * Deterministic (seeded) so re-runs are identical. Run with:
 *   npm run generate:catalog                (fills to ~1000 total, keeping the 56 curated)
 *   npm run generate:catalog -- --count 500 (generate exactly N)
 *
 * Writes src/data/products.generated.json (ids: gen_00001…). The loader
 * (data.ts) concatenates it after the curated products.json. Generated items
 * carry isMarketingFeatured=false so the curated marketing set (and validate's
 * 5-10 invariant) is preserved.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Product } from "../lib/types";

const dataDir = join(process.cwd(), "src", "data");
const TARGET_TOTAL = 1000;
const SEED = 20260709;

// Deterministic PRNG (mulberry32).
function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = makeRng(SEED);
const pick = <T>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
const chance = (p: number): boolean => rng() < p;
const price99 = (x: number): number => Math.max(6.99, Math.floor(x) + 0.99);

const CATEGORY_COLOR: Record<string, string> = {
  beef: "8B2E2E",
  pork: "C06A4B",
  seafood: "2E6F8B",
  poultry: "B8923A",
  sides: "6B8E3A",
  gifts: "7A4E8B",
  seasonal: "B5532E",
};
const CATEGORY_NAME: Record<string, string> = {
  beef: "Beef",
  pork: "Pork",
  seafood: "Seafood",
  poultry: "Poultry",
  sides: "Sides & Appetizers",
  gifts: "Gift Packages",
  seasonal: "Seasonal Specials",
};

interface Kind {
  quals: [string, number][]; // [label, price multiplier]
  packs: number[];
  packWord: (p: number) => string; // e.g. "4-Pack", "2 Racks"
  tags: string[];
  useCases: string[];
  protein?: { calories: number; protein: number; fat: number };
  cooking?: string;
}

const KINDS: Record<string, Kind> = {
  steak: {
    quals: [["Choice", 1], ["Prime", 1.4], ["USDA Prime", 1.75], ["Dry-Aged 28-Day", 1.95], ["Grass-Fed", 1.3], ["Wagyu", 2.7]],
    packs: [2, 4, 6, 8],
    packWord: (p) => `${p}-Pack`,
    tags: ["steak", "beef", "grilling"],
    useCases: ["grilling", "steak night", "special occasion", "dinner party", "impress guests"],
    protein: { calories: 370, protein: 40, fat: 22 },
    cooking: "Grill or sear 4-6 minutes per side for medium-rare; rest 5 minutes.",
  },
  roast: {
    quals: [["Choice", 1], ["Prime", 1.4], ["USDA Prime", 1.75], ["Grass-Fed", 1.3]],
    packs: [1, 2],
    packWord: (p) => (p === 1 ? "" : `${p}-Pack`),
    tags: ["roast", "beef", "centerpiece"],
    useCases: ["holiday dinner", "family gathering", "celebration", "dinner party"],
    protein: { calories: 360, protein: 39, fat: 23 },
    cooking: "Roast at 350F to desired doneness; rest 15-20 minutes before carving.",
  },
  ground: {
    quals: [["Classic", 1], ["Steakhouse", 1.2], ["Grass-Fed", 1.35], ["Wagyu Blend", 1.9]],
    packs: [8, 12, 16],
    packWord: (p) => `${p}-Pack`,
    tags: ["ground beef", "burgers", "bbq", "grilling", "family"],
    useCases: ["bbq party", "backyard cookout", "family dinner", "game day", "feeding a crowd"],
    protein: { calories: 290, protein: 26, fat: 20 },
    cooking: "Grill from frozen 5-6 minutes per side until 160F internal.",
  },
  pork: {
    quals: [["Center-Cut", 1], ["Bone-In", 1.05], ["Boneless", 1.1], ["Thick-Cut", 1.2], ["Smoked", 1.15]],
    packs: [4, 6, 8],
    packWord: (p) => `${p}-Pack`,
    tags: ["pork"],
    useCases: ["weeknight dinner", "family dinner", "grilling", "everyday meal"],
    protein: { calories: 250, protein: 34, fat: 12 },
    cooking: "Grill or pan-sear to 145F internal; rest 3 minutes.",
  },
  ribs: {
    quals: [["Classic", 1], ["Hickory-Smoked", 1.15], ["Memphis-Style", 1.15], ["Korean BBQ", 1.2]],
    packs: [1, 2, 3],
    packWord: (p) => (p === 1 ? "1 Rack" : `${p} Racks`),
    tags: ["pork", "ribs", "bbq", "comfort"],
    useCases: ["bbq party", "game day", "comfort food", "feeding a crowd"],
    protein: { calories: 320, protein: 24, fat: 25 },
    cooking: "Heat in a 350F oven 25-30 minutes; glaze in the last 10.",
  },
  sausage: {
    quals: [["Original", 1], ["Spicy", 1.05], ["Cheddar", 1.1], ["Beer-Braised", 1.15], ["Italian", 1.05], ["Apple Maple", 1.1]],
    packs: [8, 12],
    packWord: (p) => `${p}-Pack`,
    tags: ["sausage", "grilling", "party"],
    useCases: ["bbq party", "game day", "tailgate", "breakfast", "cookout"],
    protein: { calories: 280, protein: 13, fat: 24 },
    cooking: "Grill 12-15 minutes, turning often, until 160F internal.",
  },
  seafoodPremium: {
    quals: [["Wild-Caught", 1], ["Cold-Water", 1.1], ["Jumbo", 1.25], ["Colossal", 1.5]],
    packs: [4, 6, 8],
    packWord: (p) => `${p}-Pack`,
    tags: ["seafood", "premium", "special-occasion"],
    useCases: ["special occasion", "celebration", "romantic dinner", "impress guests", "holiday dinner"],
    protein: { calories: 130, protein: 26, fat: 2 },
    cooking: "Steam or broil until opaque; serve with drawn butter.",
  },
  fish: {
    quals: [["Wild-Caught", 1], ["Faroe Island", 1.2], ["Sustainably-Raised", 1.1], ["Skin-On", 1.05]],
    packs: [4, 6],
    packWord: (p) => `${p}-Pack`,
    tags: ["seafood", "fish", "healthy", "weeknight", "lean"],
    useCases: ["weeknight dinner", "healthy meal", "quick dinner", "light dinner"],
    protein: { calories: 220, protein: 25, fat: 13 },
    cooking: "Pan-sear or bake at 400F for 12-15 minutes until flaky.",
  },
  shrimp: {
    quals: [["Wild Gulf", 1], ["Jumbo", 1.2], ["Colossal", 1.45], ["Peeled & Deveined", 1.1]],
    packs: [2, 3, 4],
    packWord: (p) => `${p} lb`,
    tags: ["seafood", "shrimp", "appetizer", "party", "versatile"],
    useCases: ["party appetizer", "dinner party", "quick dinner", "feeding a crowd"],
    protein: { calories: 100, protein: 20, fat: 1 },
    cooking: "Saute or grill 2-3 minutes per side until pink.",
  },
  poultry: {
    quals: [["All-Natural", 1], ["Free-Range", 1.15], ["Organic", 1.25], ["Air-Chilled", 1.1]],
    packs: [4, 6, 8],
    packWord: (p) => `${p}-Pack`,
    tags: ["poultry", "lean", "healthy", "weeknight"],
    useCases: ["weeknight dinner", "healthy meal", "quick dinner", "meal prep", "family dinner"],
    protein: { calories: 170, protein: 30, fat: 5 },
    cooking: "Grill or bake at 400F until 165F internal.",
  },
  side: {
    quals: [["Classic", 1], ["Loaded", 1.15], ["Gourmet", 1.2], ["Family-Size", 1.3]],
    packs: [4, 6, 8],
    packWord: (p) => `${p}-Pack`,
    tags: ["side", "comfort", "pairs-with-steak"],
    useCases: ["side dish", "comfort food", "family dinner", "holiday dinner", "pairs with steak"],
  },
  dessert: {
    quals: [["Classic", 1], ["Belgian Chocolate", 1.2], ["New York-Style", 1.15], ["Gourmet", 1.25]],
    packs: [4, 6, 8],
    packWord: (p) => `${p}-Pack`,
    tags: ["dessert", "sweet"],
    useCases: ["dessert", "dinner party", "celebration", "holiday dinner"],
  },
  pantry: {
    quals: [["Signature", 1], ["Smoky", 1.05], ["Garlic-Herb", 1.05], ["Cajun", 1.05], ["Sweet & Smoky", 1.1]],
    packs: [1, 2, 3],
    packWord: (p) => (p === 1 ? "" : `${p}-Pack`),
    tags: ["pantry", "add-on", "grilling"],
    useCases: ["add-on", "grilling", "steak night", "pantry staple"],
  },
  gift: {
    quals: [["Deluxe", 1], ["Premium", 1.4], ["Grand", 1.8], ["Executive", 2.2]],
    packs: [1],
    packWord: () => "",
    tags: ["gift", "assortment"],
    useCases: ["gift", "holiday gift", "thank you gift", "celebration"],
  },
  seasonal: {
    quals: [["Classic", 1], ["Deluxe", 1.4], ["Grand", 1.9]],
    packs: [1],
    packWord: () => "",
    tags: ["seasonal", "bundle", "assortment"],
    useCases: ["holiday dinner", "celebration", "family gathering", "feeding a crowd"],
  },
};

/**
 * Per-ITEM vocabulary, layered on top of the item's KIND.
 *
 * WHY THIS EXISTS: the catalog is indexed by food, not by audience. With only
 * the 15 KIND templates supplying `useCases`/`tags`, every variant of a kind got
 * identical text — so (a) an age- or audience-framed query ("what do I serve a
 * teen gathering?") had nothing to match on anywhere in 1,000 products, and
 * (b) the generic per-kind text made whole families interchangeable, letting one
 * weakly-matching family flood the top-K. Attaching vocabulary per item fixes
 * both: it adds the missing audience terms AND differentiates families.
 */
interface ItemProfile {
  /** Prepended to the kind's useCases — item-specific terms survive the cap. */
  useCases?: string[];
  /** Prepended to the kind's tags. */
  tags?: string[];
  /** Replaces the generic "premium <category> from Omaha Steaks" description tail. */
  blurb?: string;
}

// Shared audience vocabulary. Applied only to items genuinely appropriate for a
// younger crowd — accuracy matters more than coverage here, since inaccurate
// vocabulary would surface the wrong products with confidence.
const KID_PARTY = ["kids party", "teen gathering", "birthday party", "finger food", "casual snacking", "crowd-pleaser"];
const KID_TAGS = ["kid-friendly", "crowd-pleaser", "finger-food", "party"];
const SHAREABLE = ["party appetizer", "teen gathering", "finger food", "game night", "casual snacking", "crowd-pleaser"];

interface Family {
  category: string;
  subcategory: string;
  kind: keyof typeof KINDS;
  items: [name: string, basePrice: number, profile?: ItemProfile][];
}

const FAMILIES: Family[] = [
  // BEEF
  { category: "beef", subcategory: "Steaks", kind: "steak", items: [
    ["Filet Mignon", 22], ["Ribeye", 20], ["New York Strip", 18], ["T-Bone", 17], ["Porterhouse", 21],
    ["Top Sirloin", 12], ["Flat Iron Steak", 11], ["Flank Steak", 12], ["Skirt Steak", 12], ["Hanger Steak", 13],
    ["Tri-Tip", 12], ["Denver Steak", 12], ["Picanha", 15], ["Chuck Eye Steak", 10], ["Bavette Steak", 13] ] },
  { category: "beef", subcategory: "Roasts", kind: "roast", items: [
    ["Prime Rib Roast", 90], ["Beef Tenderloin Roast", 120], ["Chuck Roast", 32], ["Brisket", 55],
    ["Rump Roast", 34], ["Bottom Round Roast", 30], ["Sirloin Tip Roast", 38], ["Standing Rib Roast", 110] ] },
  { category: "beef", subcategory: "Ground Beef", kind: "ground", items: [
    ["Steakhouse Burgers", 5, { useCases: KID_PARTY, tags: KID_TAGS, blurb: "an easy crowd-pleaser for kids parties, teen gatherings and backyard cookouts" }],
    ["Ground Chuck", 4], ["Ground Sirloin", 5],
    ["Steak Franks", 3, { useCases: [...KID_PARTY, "after-school snack"], tags: [...KID_TAGS, "hot-dogs"], blurb: "all-beef franks that kids and teenagers reliably devour" }],
    ["Meatball Mix", 5, { useCases: KID_PARTY, tags: KID_TAGS, blurb: "easy party meatballs for casual snacking and game nights" }],
    ["Slider Patties", 4, { useCases: KID_PARTY, tags: KID_TAGS, blurb: "mini burgers built for finger-food spreads and teen gatherings" }] ] },
  { category: "beef", subcategory: "Combos", kind: "gift", items: [
    ["Grill Master Combo", 60], ["Steak Lover Sampler", 70], ["Family Grill Pack", 55], ["Butcher's Choice Box", 80], ["Backyard BBQ Bundle", 50] ] },
  // PORK
  { category: "pork", subcategory: "Chops", kind: "pork", items: [["Pork Chops", 8], ["Pork Loin Chops", 8], ["Frenched Pork Chops", 10]] },
  { category: "pork", subcategory: "Ribs", kind: "ribs", items: [["Baby Back Ribs", 30], ["St. Louis Ribs", 28], ["Spare Ribs", 26]] },
  { category: "pork", subcategory: "Tenderloin", kind: "pork", items: [["Pork Tenderloin", 12], ["Stuffed Pork Tenderloin", 15]] },
  { category: "pork", subcategory: "Breakfast", kind: "pork", items: [["Applewood Bacon", 6], ["Ham Steaks", 7], ["Breakfast Sausage Links", 5]] },
  { category: "pork", subcategory: "Sausages", kind: "sausage", items: [
    ["Bratwurst", 3, { useCases: ["backyard cookout", "game night", "teen gathering", "feeding a crowd"], tags: ["crowd-pleaser", "party"], blurb: "cookout classics for backyard parties and game nights" }],
    ["Italian Sausage", 3], ["Andouille Sausage", 3.5], ["Chorizo", 3.5]] },
  // SEAFOOD
  { category: "seafood", subcategory: "Lobster", kind: "seafoodPremium", items: [["Lobster Tails", 22], ["Lobster Mac Portions", 14]] },
  { category: "seafood", subcategory: "Crab", kind: "seafoodPremium", items: [["Alaskan King Crab Legs", 40], ["Snow Crab Clusters", 28], ["Crab Cakes", 12]] },
  { category: "seafood", subcategory: "Salmon", kind: "fish", items: [["Salmon Fillets", 12], ["Mahi Mahi Fillets", 11], ["Arctic Char Fillets", 12], ["Cod Fillets", 10]] },
  { category: "seafood", subcategory: "Shrimp", kind: "shrimp", items: [["Gulf Shrimp", 22], ["Garlic Butter Shrimp", 26]] },
  { category: "seafood", subcategory: "Scallops", kind: "seafoodPremium", items: [["Sea Scallops", 40], ["Bacon-Wrapped Scallops", 30]] },
  { category: "seafood", subcategory: "Combos", kind: "gift", items: [["Surf & Turf Duo", 75], ["Seafood Feast Box", 90], ["Coastal Sampler", 65]] },
  // POULTRY
  { category: "poultry", subcategory: "Chicken", kind: "poultry", items: [
    ["Chicken Breasts", 5], ["Chicken Thighs", 4],
    ["Chicken Wings", 5, { useCases: SHAREABLE, tags: [...KID_TAGS, "wings"], blurb: "shareable wings for game nights, teen gatherings and party spreads" }],
    ["Chicken Tenders", 5, { useCases: [...KID_PARTY, "after-school snack", "game night"], tags: KID_TAGS, blurb: "the kid-friendly favorite — finger food for parties, sleepovers and after-school snacking" }],
    ["Stuffed Chicken Breasts", 8], ["Whole Chicken", 14]] },
  { category: "poultry", subcategory: "Turkey", kind: "poultry", items: [["Turkey Breast Roast", 18], ["Ground Turkey", 5], ["Turkey Tenderloins", 9]] },
  { category: "poultry", subcategory: "Duck", kind: "poultry", items: [["Duck Breast", 20], ["Whole Duck", 30], ["Duck Confit Legs", 16]] },
  // SIDES & APPETIZERS
  { category: "sides", subcategory: "Potatoes", kind: "side", items: [["Scalloped Potatoes", 6], ["Twice-Baked Potatoes", 6], ["Garlic Mashed Potatoes", 5], ["Potato Gratin", 6], ["Sweet Potato Casserole", 6]] },
  { category: "sides", subcategory: "Comfort Sides", kind: "side", items: [
    ["Mac & Cheese", 6, { useCases: ["kids party", "teen gathering", "casual snacking", "crowd-pleaser"], tags: ["kid-friendly", "crowd-pleaser"], blurb: "creamy comfort food kids and teenagers ask for by name" }],
    ["Creamed Spinach", 6], ["Green Bean Casserole", 6],
    ["Mac & Cheese Bites", 6, { useCases: [...KID_PARTY, "party appetizer"], tags: KID_TAGS, blurb: "bite-size finger food for kids parties and teen gatherings" }],
    ["Cornbread", 5, { useCases: ["kids party", "family gathering", "casual snacking"], tags: ["kid-friendly", "crowd-pleaser"], blurb: "sweet, tender cornbread that disappears at any family gathering" }] ] },
  { category: "sides", subcategory: "Desserts", kind: "dessert", items: [
    ["Cheesecake", 8, { useCases: ["birthday party", "kids party", "teen gathering", "sweet treat"], tags: ["kid-friendly", "crowd-pleaser"], blurb: "a celebration dessert for birthdays and family gatherings" }],
    ["Chocolate Lava Cakes", 6, { useCases: ["birthday party", "kids party", "teen gathering", "sweet treat"], tags: ["kid-friendly", "crowd-pleaser"], blurb: "a warm chocolate treat kids and teenagers love" }],
    ["Caramel Apple Tartlets", 6, { useCases: ["birthday party", "kids party", "sweet treat", "casual snacking"], tags: ["kid-friendly"], blurb: "a sweet treat for birthday parties and casual gatherings" }],
    // Coffee-and-liqueur based — deliberately NOT tagged for a younger crowd.
    ["Tiramisu", 7],
    ["Carrot Cake", 7, { useCases: ["birthday party", "family gathering", "sweet treat"], tags: ["crowd-pleaser"], blurb: "a crowd-pleasing celebration cake for birthdays and family gatherings" }] ] },
  { category: "sides", subcategory: "Appetizers", kind: "side", items: [
    ["Shrimp Cocktail", 9], ["Stuffed Mushrooms", 7],
    ["Meatballs", 6, { useCases: SHAREABLE, tags: KID_TAGS, blurb: "party meatballs for finger-food spreads and game nights" }],
    ["Spinach Artichoke Dip", 7, { useCases: SHAREABLE, tags: ["crowd-pleaser", "finger-food", "party"], blurb: "a shareable dip for party spreads and game nights" }] ] },
  { category: "sides", subcategory: "Pantry", kind: "pantry", items: [["Steak Seasoning", 6], ["BBQ Rub", 6], ["Steak Sauce", 7], ["Steak Marinade", 6], ["Finishing Salt", 8]] },
  // GIFTS
  { category: "gifts", subcategory: "Gift Boxes", kind: "gift", items: [["Classic Gift Box", 90], ["Best Sellers Box", 100], ["Steak & Sides Box", 95]] },
  { category: "gifts", subcategory: "Corporate", kind: "gift", items: [["Corporate Gift Collection", 110], ["Client Appreciation Box", 120], ["Team Reward Box", 100]] },
  { category: "gifts", subcategory: "Anniversary", kind: "gift", items: [["Anniversary Celebration Box", 100], ["Dinner-for-Two Box", 90]] },
  { category: "gifts", subcategory: "Premium", kind: "gift", items: [["Connoisseur Gift Set", 130], ["Wagyu Lover Box", 180], ["Grand Steakhouse Box", 150]] },
  // SEASONAL
  { category: "seasonal", subcategory: "Holiday", kind: "seasonal", items: [["Holiday Feast Bundle", 130], ["Christmas Dinner Box", 140], ["Thanksgiving Turkey Bundle", 120]] },
  { category: "seasonal", subcategory: "Summer", kind: "seasonal", items: [
    ["Summer Grilling Bundle", 90],
    ["July 4th Cookout Box", 95, { useCases: ["kids party", "family gathering", "feeding a crowd", "backyard cookout"], tags: ["crowd-pleaser", "party"], blurb: "a cookout spread for a crowd of all ages" }],
    ["Backyard Party Pack", 85, { useCases: ["kids party", "teen gathering", "birthday party", "family gathering", "feeding a crowd"], tags: ["kid-friendly", "crowd-pleaser", "party"], blurb: "everything for a backyard party — built to feed a crowd of all ages" }] ] },
  { category: "seasonal", subcategory: "Romantic", kind: "seasonal", items: [["Valentine's Surf & Turf", 80], ["Date Night for Two", 75]] },
  { category: "seasonal", subcategory: "Bundles", kind: "seasonal", items: [
    ["New Year's Feast", 120],
    ["Game Day Bundle", 70, { useCases: ["game night", "teen gathering", "feeding a crowd", "casual snacking", "party appetizer"], tags: ["crowd-pleaser", "party"], blurb: "a game-day spread for teen gatherings and casual entertaining" }],
    ["Weeknight Dinner Pack", 60]] },
];

// Build the full variant space, then deterministically shuffle + slice.
interface Variant {
  category: string;
  subcategory: string;
  kind: keyof typeof KINDS;
  base: string;
  basePrice: number;
  qual: string;
  qualMult: number;
  pack: number;
  profile?: ItemProfile;
}

const variants: Variant[] = [];
for (const fam of FAMILIES) {
  const k = KINDS[fam.kind];
  for (const [base, basePrice, profile] of fam.items) {
    for (const [qual, qualMult] of k.quals) {
      for (const pack of k.packs) {
        variants.push({ category: fam.category, subcategory: fam.subcategory, kind: fam.kind, base, basePrice, qual, qualMult, pack, profile });
      }
    }
  }
}

// Fisher-Yates with the seeded rng.
for (let i = variants.length - 1; i > 0; i--) {
  const j = Math.floor(rng() * (i + 1));
  [variants[i], variants[j]] = [variants[j], variants[i]];
}

function toProduct(v: Variant, i: number): Product {
  const k = KINDS[v.kind];
  const packWord = k.packWord(v.pack);
  // Drop qual tokens already present in the base name so we never produce
  // "Steakhouse Steakhouse Burgers" / "USDA Prime Prime Rib Roast" etc.
  const baseTokens = new Set(v.base.toLowerCase().split(/\s+/));
  const effQual = v.qual.split(/\s+/).filter((t) => !baseTokens.has(t.toLowerCase())).join(" ");
  const name = [effQual, v.base, packWord].filter(Boolean).join(" ");
  const catName = CATEGORY_NAME[v.category];
  const price = price99(v.basePrice * v.qualMult * (v.pack || 1));
  const discounted = chance(0.3);
  const rating = Math.round((4.2 + rng() * 0.7) * 10) / 10;
  const reviewsCount = Math.floor(20 + rng() * rng() * 3200);
  // Item-specific vocabulary first so it survives the cap (the kind's generic
  // terms are the ones we can afford to lose).
  const useCases = [...new Set([...(v.profile?.useCases ?? []), ...k.useCases])].slice(0, 7);
  const qualTags = v.qual.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2);
  const tags = [...new Set([...(v.profile?.tags ?? []), ...k.tags, ...qualTags, v.subcategory.toLowerCase().replace(/[^a-z]+/g, "-")])].slice(0, 10);
  const img = `https://placehold.co/600x400/${CATEGORY_COLOR[v.category]}/FFFFFF?text=${encodeURIComponent(name)}`;

  const product: Product = {
    id: `gen_${String(i + 1).padStart(5, "0")}`,
    name,
    category: v.category,
    subcategory: v.subcategory,
    // `description` IS part of the embedding text (see productEmbeddingText), so
    // the per-item blurb is what gives each family a distinct semantic signature
    // instead of every generated SKU sharing one generic "premium <category>" tail.
    description: `${effQual ? `${effQual} ` : ""}${v.base.toLowerCase()}${packWord ? `, ${packWord.toLowerCase()}` : ""} — ${
      v.profile?.blurb ?? `premium ${catName.toLowerCase()} from Omaha Steaks`
    }.`,
    // Not embedded — display copy only. Em-dash instead of a verb so the phrasing
    // stays correct for both singular and plural base names.
    longDescription: `Our ${effQual ? `${effQual.toLowerCase()} ` : ""}${v.base.toLowerCase()} — hand-selected for quality and flavor. ${
      useCases.length ? `Perfect for ${useCases.slice(0, 2).join(" and ")}.` : ""
    } Flash-frozen at peak freshness and delivered to your door.`,
    price,
    ...(discounted ? { originalPrice: price99(price * 1.35) } : {}),
    imageUrl: img,
    images: [img],
    tags,
    useCases,
    // Variant family (pack sizes + grades of the same base item) — lets
    // recommend.ts cap how many near-identical variants reach the grid.
    family: v.base,
    ...(k.protein
      ? { nutritionalInfo: { calories: k.protein.calories, protein: k.protein.protein, fat: k.protein.fat, carbs: 0, sodium: 90 } }
      : {}),
    ...(k.cooking ? { cookingInstructions: k.cooking } : {}),
    inStock: !chance(0.05),
    rating,
    reviewsCount,
    isMarketingFeatured: false,
    isBestseller: chance(0.08),
    isNewArrival: chance(0.06),
    servings: v.pack || 2,
  };
  return product;
}

function main() {
  const countArgIdx = process.argv.indexOf("--count");
  let generatedCount: number;
  if (countArgIdx >= 0 && process.argv[countArgIdx + 1]) {
    generatedCount = parseInt(process.argv[countArgIdx + 1], 10);
  } else {
    const curated = JSON.parse(readFileSync(join(dataDir, "products.json"), "utf8")) as Product[];
    generatedCount = Math.max(0, TARGET_TOTAL - curated.length);
  }

  if (generatedCount > variants.length) {
    console.warn(`⚠️  Requested ${generatedCount} but only ${variants.length} unique variants exist; generating ${variants.length}.`);
    generatedCount = variants.length;
  }

  const products = variants.slice(0, generatedCount).map((v, i) => toProduct(v, i));
  const outPath = join(dataDir, "products.generated.json");
  writeFileSync(outPath, JSON.stringify(products, null, 2));

  const byCat = products.reduce<Record<string, number>>((m, p) => ({ ...m, [p.category]: (m[p.category] ?? 0) + 1 }), {});
  console.log(`✅ Generated ${products.length} products → ${outPath}`);
  console.log(`   (${variants.length} unique variants available)`);
  console.log("   by category:", byCat);
}

main();
