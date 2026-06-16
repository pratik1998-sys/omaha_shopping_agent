/**
 * Phase 1 verification: validate the mock catalog and categories.
 * Run with: npx tsx src/scripts/validate-catalog.ts
 *
 * Checks structural integrity (required fields, types), referential integrity
 * (every product.category exists, subcategory is declared), and the POC targets
 * (50+ products, 5-10 marketing-featured, all 7 categories populated).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Category, Product } from "../lib/types/index.ts";

const root = process.cwd();
const products = JSON.parse(
  readFileSync(join(root, "src/data/products.json"), "utf8"),
) as Product[];
const categories = JSON.parse(
  readFileSync(join(root, "src/data/categories.json"), "utf8"),
) as Category[];

const errors: string[] = [];
const ids = new Set<string>();
const catById = new Map(categories.map((c) => [c.id, c]));

const REQUIRED_STRING = ["id", "name", "category", "subcategory", "description", "longDescription", "imageUrl"] as const;
const REQUIRED_ARRAY = ["images", "tags", "useCases"] as const;

for (const p of products) {
  const where = p?.id ?? "(missing id)";
  const rec = p as unknown as Record<string, unknown>;
  for (const f of REQUIRED_STRING) {
    if (typeof rec[f] !== "string" || !rec[f]) {
      errors.push(`${where}: missing/empty string field "${f}"`);
    }
  }
  for (const f of REQUIRED_ARRAY) {
    const v = rec[f];
    if (!Array.isArray(v) || v.length === 0) errors.push(`${where}: "${f}" must be a non-empty array`);
  }
  if (typeof p.price !== "number" || p.price <= 0) errors.push(`${where}: price must be a positive number`);
  if (p.originalPrice !== undefined && p.originalPrice <= p.price) {
    errors.push(`${where}: originalPrice (${p.originalPrice}) should be > price (${p.price})`);
  }
  if (typeof p.rating !== "number" || p.rating < 0 || p.rating > 5) errors.push(`${where}: rating must be 0-5`);
  if (typeof p.reviewsCount !== "number" || p.reviewsCount < 0) errors.push(`${where}: reviewsCount must be >= 0`);
  for (const f of ["inStock", "isMarketingFeatured", "isBestseller", "isNewArrival"] as const) {
    if (typeof rec[f] !== "boolean") errors.push(`${where}: "${f}" must be boolean`);
  }
  if (ids.has(p.id)) errors.push(`${where}: duplicate id`);
  ids.add(p.id);

  const cat = catById.get(p.category);
  if (!cat) {
    errors.push(`${where}: category "${p.category}" not found in categories.json`);
  } else if (!cat.subcategories.includes(p.subcategory)) {
    errors.push(`${where}: subcategory "${p.subcategory}" not declared under category "${p.category}"`);
  }
}

// Aggregate stats
const byCategory = new Map<string, number>();
for (const p of products) byCategory.set(p.category, (byCategory.get(p.category) ?? 0) + 1);
const marketing = products.filter((p) => p.isMarketingFeatured);
const bestsellers = products.filter((p) => p.isBestseller);
const newArrivals = products.filter((p) => p.isNewArrival);

// POC target assertions
if (products.length < 50) errors.push(`Need 50+ products, found ${products.length}`);
if (marketing.length < 5 || marketing.length > 10) errors.push(`Need 5-10 marketing-featured, found ${marketing.length}`);
for (const c of categories) {
  if (!byCategory.get(c.id)) errors.push(`Category "${c.id}" has no products`);
}

// Report
console.log("=== Catalog validation ===");
console.log(`Products:           ${products.length}`);
console.log(`Categories:         ${categories.length}`);
console.log(`Marketing-featured: ${marketing.length}  [${marketing.map((p) => p.id).join(", ")}]`);
console.log(`Bestsellers:        ${bestsellers.length}`);
console.log(`New arrivals:       ${newArrivals.length}`);
console.log("By category:");
for (const c of categories) console.log(`  - ${c.id.padEnd(9)} ${byCategory.get(c.id) ?? 0}`);

if (errors.length) {
  console.error(`\n❌ ${errors.length} validation error(s):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("\n✅ Catalog valid — all checks passed.");
