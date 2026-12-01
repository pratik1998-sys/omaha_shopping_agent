// Chat endpoint — runs the agent and streams the result as newline-delimited
// JSON (NDJSON). Event shapes (one JSON object per line):
//   { "type": "start",  "sessionId": "..." }
//   { "type": "text",   "delta": "...", "reset"?: true }   (repeated, live as the model generates)
//   { "type": "meta",   "products": [...], "reasons": {...}, "action": {...}|null,
//                       "suggestions": [...], "toolCalls": ["name", ...], "cart": {...} }
//   { "type": "error",  "message": "..." }
//   { "type": "done" }
//
// Text deltas are forwarded live from runAgent's onTextDelta while the tool-use
// loop is still running. `reset: true` marks the first delta of a later text
// segment: the client replaces an earlier pre-tool preamble instead of appending.
// products / reasons / action / suggestions arrive once, in the `meta` trailer,
// after the loop finishes. The client-side parser is src/lib/store/useStore.ts —
// change the two together.
import { cartSnapshot } from "@/lib/api/cart";
import { runAgent } from "@/lib/agent/orchestrator";
import { sessionStore } from "@/lib/db/session";
import { trace } from "@/lib/debug";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A turn is 1 gateway round-trip when no tool is called and 2+ when the agent
// searches (capped at MAX_STEPS in the orchestrator), so allow more than the
// default serverless budget.
export const maxDuration = 60;

interface ChatBody {
  message?: string;
  sessionId?: string;
  history?: { role: "user" | "assistant"; content: string }[];
}

export async function POST(req: Request) {
  let body: ChatBody;
  try {
    body = (await req.json()) as ChatBody;
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const message = body.message?.trim();
  if (!message) return Response.json({ error: "Missing 'message'." }, { status: 400 });

  const session = sessionStore.getOrCreate(body.sessionId);
  const history = Array.isArray(body.history) ? body.history.slice(-10) : undefined;
  trace("api/chat", "2. POST received", { message, sessionId: session.sessionId, historyTurns: history?.length ?? 0 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      try {
        send({ type: "start", sessionId: session.sessionId });

        // Stream the reply's tokens to the client as the model generates them
        // (real streaming — the `reset` flag lets a later segment supersede an
        // earlier pre-tool preamble in the same bubble).
        let streamedAnyText = false;
        const result = await runAgent(
          { message, sessionId: session.sessionId, history },
          (delta, { reset }) => {
            streamedAnyText = true;
            send({ type: "text", delta, ...(reset ? { reset: true } : {}) });
          },
        );
        trace("api/chat", "6. agent result", {
          textLen: result.responseText.length,
          products: result.products.length,
          action: result.action?.type ?? null,
          tools: result.toolCalls.map((t) => t.name),
        });

        // Fallback if the agent only acted (no prose) or streamed nothing.
        if (!streamedAnyText) send({ type: "text", delta: result.responseText || "Here's what I found." });

        send({
          type: "meta",
          products: result.products,
          reasons: result.productReasons,
          action: result.action ?? null,
          suggestions: result.suggestions,
          toolCalls: result.toolCalls.map((t) => t.name),
          cart: cartSnapshot(session.sessionId),
        });
        send({ type: "done" });
        trace("api/chat", "7. streamed meta + done");
      } catch (err) {
        console.error("[/api/chat] agent error:", err);
        send({
          type: "error",
          message: "Sorry — I had trouble reaching the assistant just now. Please try again.",
        });
        send({ type: "done" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
