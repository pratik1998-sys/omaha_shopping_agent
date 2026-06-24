// Single product details. GET /api/products/<id>
import { NextResponse } from "next/server";
import { getProductById } from "@/lib/db/products";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const product = getProductById(id);
  if (!product) {
    return NextResponse.json({ error: `No product with id '${id}'.` }, { status: 404 });
  }
  return NextResponse.json({ product });
}
