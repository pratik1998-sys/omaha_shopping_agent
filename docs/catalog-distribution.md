# Catalog Distribution

Category- and subcategory-level distribution of the product catalog used by the
shopping agent + Upstash Vector index.

- **Total:** 1,000 products across **7 categories / 31 subcategories** (31 category+subcategory pairs; 30 distinct subcategory *names* — `Combos` appears under both Beef and Seafood)
- **Composition:** 56 curated demo products (`prod_*` ids, [products.json](../src/data/products.json)) + 944 generated SKUs (`gen_*` ids, [products.generated.json](../src/data/products.generated.json), produced by [generate-catalog.ts](../src/scripts/generate-catalog.ts))
- All 1,000 are embedded/indexed in Upstash Vector for semantic search.

## By category

| Category | Products | % of catalog |
|---|---:|---:|
| Beef | 376 | 37.6% |
| Sides & Appetizers | 208 | 20.8% |
| Pork | 145 | 14.5% |
| Seafood | 112 | 11.2% |
| Poultry | 102 | 10.2% |
| Gift Packages | 32 | 3.2% |
| Seasonal Specials | 25 | 2.5% |
| **Total** | **1,000** | **100%** |

## By subcategory

### Beef — 376
| Subcategory | Count |
|---|---:|
| Steaks | 262 |
| Ground Beef | 51 |
| Roasts | 48 |
| Combos | 15 |

### Pork — 145
| Subcategory | Count |
|---|---:|
| Chops | 34 |
| Sausages | 31 |
| Breakfast | 30 |
| Ribs | 27 |
| Tenderloin | 23 |

### Seafood — 112
| Subcategory | Count |
|---|---:|
| Crab | 27 |
| Salmon | 21 |
| Lobster | 20 |
| Scallops | 19 |
| Shrimp | 14 |
| Combos | 11 |

### Poultry — 102
| Subcategory | Count |
|---|---:|
| Chicken | 50 |
| Turkey | 27 |
| Duck | 25 |

### Sides & Appetizers — 208
| Subcategory | Count |
|---|---:|
| Pantry | 49 |
| Desserts | 47 |
| Potatoes | 43 |
| Comfort Sides | 39 |
| Appetizers | 30 |

### Gift Packages — 32
| Subcategory | Count |
|---|---:|
| Gift Boxes | 10 |
| Corporate | 8 |
| Premium | 8 |
| Anniversary | 6 |

### Seasonal Specials — 25
| Subcategory | Count |
|---|---:|
| Summer | 7 |
| Bundles | 6 |
| Holiday | 6 |
| Romantic | 6 |

## Occasion & audience vocabulary

The catalog is indexed by **food** — what a product is and when you'd serve it. Any
query framed by *audience* rather than food therefore depends entirely on the
vocabulary carried in each product's `description`, `tags` and `useCases` (the
fields that make up the embedding text — see `productEmbeddingText`).

Originally that vocabulary was adult-occasion only (*dinner party, romantic dinner,
steak night, impress guests*): across all 1,000 products `children`/`teen` appeared
**0** times and `kids` once. So *"what do I serve a gathering of 10-19 year olds?"*
had nothing to match, and collapsed onto whichever records were blandest.

Each item in `FAMILIES` can now carry an **`ItemProfile`** (`useCases`, `tags`, and
a `blurb` used as the description tail), layered on top of its `KIND` defaults.
Attaching this per *item* rather than per *kind* does double duty: it supplies the
missing terms **and** gives each family a distinct semantic signature, so one
family can no longer stand in for every other.

Counts below are products whose **embedded text** (`name` + `description` +
`longDescription` + `tags` + `useCases`) contains the term as a substring, measured
over the combined 1,000-product catalog before and after the vocabulary pass
(commit `3267721`). Keep this methodology when refreshing the table — an earlier
revision measured two rows differently (`crowd-pleaser` as an exact tag, `birthday
party`'s before-column as just `birthday`) and reported 0/138 and 2 for them.

| Term | Products before | after |
|---|---:|---:|
| `kids` | 1 | 103 |
| `teen` | 0 | 120 |
| `kid-friendly` | 0 | 120 |
| `crowd-pleaser` | 1 | 139 |
| `finger food` | 0 | 77 |
| `birthday party` | 0 | 92 |
| `casual snacking` | 0 | 104 |
| distinct `useCases` sets | 70 | 85 |

Vocabulary is applied only where it is **accurate** — burgers, franks, sliders,
meatballs, wings, tenders, mac & cheese, cornbread, most desserts, and the party
bundles. Tiramisu is deliberately excluded (coffee/liqueur), because inaccurate
vocabulary surfaces the wrong products with confidence.

**Residual, worth knowing:** generated descriptions end in a shared tail, and the
generic `"premium beef from Omaha Steaks."` still covers **328** products (was 361;
distinct tails went 63 → 81). Steaks and roasts have no `ItemProfile`, so they
remain the blandest — and therefore the most "average" — records in the index. They
no longer win occasion queries, because the enriched items now outrank them, but a
query diluted in some *other* direction could still land there. Giving the steak and
roast items real blurbs would shrink that sink further.

Generated products also carry **`family`** (the base item name), which
`recommend.ts` and the orchestrator use to cap near-identical pack-size/grade
variants so one family can't fill the grid.

## Notes

- **Beef-heavy by design** (~38%) — realistic for a steak-first retailer. Within beef, Steaks dominate because the generator expands base cuts (Filet Mignon, Ribeye, NY Strip, Porterhouse, T-Bone, Top Sirloin, Flat Iron, Flank, Skirt, Hanger, Tri-Tip, Denver, Picanha, Chuck Eye, Bavette) × grades (Choice / Prime / USDA Prime / Dry-Aged / Grass-Fed / Wagyu) × pack sizes (2/4/6/8).
- The 1,000 products collapse to just **133 variant families** (distinct `productFamily()` keys — the largest are `ribeye` 21, `t-bone` 20, `filet mignon` 19; only 14 families are a single product). Every pack size and grade of one base item therefore carries near-identical embedding text — the reason the variety caps exist. Re-measure with `productFamily()` from [products.ts](../src/lib/db/products.ts), not by counting distinct names (998) or pack-stripped names (518), which overstate the variety the retrieval layer actually sees.
- Every subcategory declared in [categories.json](../src/data/categories.json) is populated (verified by `npm run validate`).
- Distribution is **deterministic** (seeded generator), so re-running `npm run generate:catalog` reproduces the same catalog.

### Regenerating / re-checking

```bash
npm run generate:catalog   # rebuild products.generated.json (fills to ~1000)
npm run validate           # integrity + counts over the combined catalog
npm run seed               # recompute local embeddings.json (local-dev search only)
npm run migrate:upstash    # re-index in Upstash — REQUIRED after any catalog edit
npm run verify:index       # confirm the index matches the catalog on disk
```

**`migrate:upstash` is not optional after a catalog change.** Upstash embeds the
composed text server-side, so editing a `description`, `tags` or `useCases` without
re-migrating leaves retrieval scoring against the OLD text — silently, with no error
anywhere. `npm run verify:index` fetches every product's indexed source text and
diffs it against `productEmbeddingText(p)`, exiting non-zero on any drift.

`--reset` is only needed when product **ids** disappear (it clears the index first).
Ids are deterministic from the seeded generator, so an ordinary regeneration keeps
them stable and a plain upsert replaces every vector with nothing orphaned.

*Snapshot generated 2026-08-28 from the combined catalog (counts unchanged from the
2026-07-09 snapshot — the occasion-vocabulary regeneration is deterministic and kept
every id and category count stable).*

*Figures re-verified against the catalog on disk 2026-09-16: all category and
subcategory counts confirmed exact; the subcategory total corrected 30 → 31, the
variant-family count 370 → 133, and two vocabulary rows re-measured on the table's
stated methodology. The `328` generic-tail and `63 → 81` distinct-tail figures were
confirmed correct.*
