// Cart operations.
//   GET  /api/cart?sessionId=<id>
//   POST /api/cart  { sessionId, productId, quantity?, op: "add" | "remove" }
import { NextResponse } from "next/server";
import { cartSnapshot } from "@/lib/api/cart";
import { getProductById } from "@/lib/db/products";
import { sessionStore } from "@/lib/db/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("sessionId");
  if (!sessionId) {
    return NextResponse.json({ error: "Missing required query parameter 'sessionId'." }, { status: 400 });
  }
  return NextResponse.json({ sessionId, cart: cartSnapshot(sessionId) });
}

interface CartPostBody {
  sessionId?: string;
  productId?: string;
  quantity?: number;
  op?: "add" | "remove";
}

export async function POST(req: Request) {
  let body: CartPostBody;
  try {
    body = (await req.json()) as CartPostBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const { sessionId, productId, quantity, op = "add" } = body;
  if (!sessionId) return NextResponse.json({ error: "Missing 'sessionId'." }, { status: 400 });
  if (!productId) return NextResponse.json({ error: "Missing 'productId'." }, { status: 400 });
  if (op !== "add" && op !== "remove") {
    return NextResponse.json({ error: "'op' must be 'add' or 'remove'." }, { status: 400 });
  }

  const qty = typeof quantity === "number" && quantity > 0 ? Math.floor(quantity) : 1;

  if (op === "add") {
    const product = getProductById(productId);
    if (!product) return NextResponse.json({ error: `No product with id '${productId}'.` }, { status: 404 });
    sessionStore.addToCart(sessionId, product, qty);
  } else {
    sessionStore.removeFromCart(sessionId, productId, quantity);
  }

  return NextResponse.json({ sessionId, cart: cartSnapshot(sessionId) });
}
