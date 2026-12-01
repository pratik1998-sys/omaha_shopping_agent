// Session management.
//   POST /api/session                  → create a new session
//   GET  /api/session?sessionId=<id>   → fetch (or rebind) a session
import { NextResponse } from "next/server";
import { cartSnapshot } from "@/lib/api/cart";
import { sessionStore } from "@/lib/db/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  const session = sessionStore.create();
  return NextResponse.json({ sessionId: session.sessionId, cart: cartSnapshot(session.sessionId) }, { status: 201 });
}

export async function GET(req: Request) {
  const sessionId = new URL(req.url).searchParams.get("sessionId") ?? undefined;
  // getOrCreate lets a client re-bind a sessionId it kept in localStorage. The cart
  // and history come back only if this server instance still holds that session;
  // otherwise the id gets a fresh, empty one.
  const session = sessionStore.getOrCreate(sessionId);
  return NextResponse.json({
    sessionId: session.sessionId,
    cart: cartSnapshot(session.sessionId),
    searchHistory: session.searchHistory.map((s) => s.query),
  });
}
