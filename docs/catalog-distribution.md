# Catalog Distribution

Category- and subcategory-level distribution of the product catalog used by the
shopping agent + Upstash Vector index.

- **Total:** 1,000 products across **7 categories / 30 subcategories**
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

## Notes

- **Beef-heavy by design** (~38%) — realistic for a steak-first retailer. Within beef, Steaks dominate because the generator expands base cuts (Filet Mignon, Ribeye, NY Strip, Porterhouse, T-Bone, Top Sirloin, Flat Iron, Flank, Skirt, Hanger, Tri-Tip, Denver, Picanha, Chuck Eye, Bavette) × grades (Choice / Prime / USDA Prime / Dry-Aged / Grass-Fed / Wagyu) × pack sizes (2/4/6/8).
- Every subcategory declared in [categories.json](../src/data/categories.json) is populated (verified by `npm run validate`).
- Distribution is **deterministic** (seeded generator), so re-running `npm run generate:catalog` reproduces the same catalog.

### Regenerating / re-checking

```bash
npm run generate:catalog        # rebuild products.generated.json (fills to ~1000)
npm run validate                # integrity + counts over the combined catalog
npm run migrate:upstash -- --reset   # re-index all products in Upstash
```

_Snapshot generated 2026-07-09 from the combined catalog._
