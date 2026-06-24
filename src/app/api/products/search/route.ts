// Product search (LLM-free) — reuses the same recommendation pipeline as the
// agent's search_products tool, so ranking is consistent everywhere.
//   GET /api/products/search?q=...&category=...&minPrice=...&maxPrice=...&limit=...&sessionId=...
import { NextResponse } from "next/server";
import { recommendProducts } from "@/lib/agent/recommend";
import type { ProductFilters } from "@/lib/db/vector";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CATEGORY_IDS = new Set(["beef", "pork", "seafood", "poultry", "sides", "gifts", "seasonal"]);

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const query = params.get("q")?.trim();
  if (!query) {
    return NextResponse.json({ error: "Missing required query parameter 'q'." }, { status: 400 });
  }

  const filters: ProductFilters = { inStockOnly: true };
  const category = params.get("category")?.trim();
  if (category) {
    if (!CATEGORY_IDS.has(category)) {
      return NextResponse.json({ error: `Unknown category '${category}'.` }, { status: 400 });
    }
    filters.category = category;
  }
  const minPrice = Number(params.get("minPrice"));
  const maxPrice = Number(params.get("maxPrice"));
  if (params.get("minPrice") && Number.isFinite(minPrice)) filters.minPrice = minPrice;
  if (params.get("maxPrice") && Number.isFinite(maxPrice)) filters.maxPrice = maxPrice;

  const limitRaw = Number(params.get("limit"));
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 12) : 6;
  const sessionId = params.get("sessionId") ?? undefined;

  const recs = await recommendProducts(query, { sessionId, filters, limit });
  return NextResponse.json({
    query,
    results: recs.map((r) => ({ ...r.product, reason: r.reason })),
  });
}
