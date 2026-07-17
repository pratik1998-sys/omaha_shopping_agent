# Latency Optimization — Implementation Summary

Reduces the agent's *perceived* response time by streaming the reply as it's generated and stopping the serialization of batched tool calls. No change to what the agent does or to the product/cart/action behavior.

## Problem

The reply felt slow. Investigation ruled out the suspected cause and found the real ones:

- **The product-reorder logic was NOT the cause** — measured at **~13 µs/call** (a pure in-memory sort over ≤10 items).
- **No real streaming.** The route awaited the *entire* agent tool-use loop (every gateway round-trip) to finish, then "fake-streamed" the finished text with an artificial `sleep(10)` per 16-char chunk. Time-to-first-token = the whole turn, plus ~100–200 ms of pointless delay.
- **Sequential tool execution.** Batched tool calls ran in a `for … await` loop, so two `search_products` in one step cost ~2× the ~450 ms Upstash latency instead of running concurrently.

## Changes

### 1. Real token streaming
The final answer now streams token-by-token as the model produces it.

- **[src/lib/agent/orchestrator.ts](../src/lib/agent/orchestrator.ts)** — `runAgent` gained an optional callback:
  ```ts
  runAgent(input, onTextDelta?: (delta: string, opts: { reset: boolean }) => void)
  ```
  Each loop step now uses `anthropic.messages.stream(...)` and `await stream.finalMessage()` (instead of `messages.create`). Text deltas are forwarded live via `stream.on("text", …)`; `finalMessage()` still yields the assembled message (`content`, `stop_reason`) for the unchanged tool-handling logic. A no-op `stream.on("error", () => {})` prevents an unhandled `error` event (real errors still surface via the `finalMessage()` rejection).
- **[src/app/api/chat/route.ts](../src/app/api/chat/route.ts)** — passes `onTextDelta` that emits `{ type: "text", delta, reset? }` events **live** during the turn; the fake-stream chunk loop and the `sleep` helper were removed. Adds an empty-text fallback (`if (!streamedAnyText) …`) for turns where the agent only acts (no prose). The `meta` + `done` trailer is unchanged.
- **[src/lib/store/useStore.ts](../src/lib/store/useStore.ts)** — the `text` handler honors the new `reset` flag (replace the bubble content instead of appending).

**The `reset` flag (correctness detail).** Claude sometimes emits a short "let me look that up" preamble before a tool call. Since only the *last* text-emitting step is the real answer, the orchestrator marks the first delta of a later text segment with `reset: true`, telling the client to clear the preamble and stream the final answer cleanly. Verified: with a real preamble present, the client-reconstructed text exactly equals the final answer.

### 2. Parallel tool execution
- **[src/lib/agent/orchestrator.ts](../src/lib/agent/orchestrator.ts)** — a step's tool calls now run with `Promise.all(toolUses.map((c) => executeTool(...)))`, then results are folded back **in original order** to keep product accumulation deterministic (de-dup by id, "first reason wins"). `executeTool` never throws, so `Promise.all` can't reject. Session mutations are synchronous JS (no data race in Node's single thread).

### 3. Removed the fake typing delay
- The `sleep(10)`-per-chunk simulated-typing loop in the route was deleted (superseded by real deltas) — removes ~100–200 ms/turn of pure overhead.

## Streaming protocol change

The `/api/chat` NDJSON `text` event may now carry an optional flag:

```jsonc
{ "type": "text", "delta": "…", "reset": true }   // reset omitted (falsy) for normal appends
```

`start`, `meta`, `done`, and `error` events are unchanged.

## Results (measured)

| Check | Result |
|---|---|
| Gateway SSE streaming probe | Headers 1.4 s · **first token 1.6 s** · last 4.9 s · spread 3.3 s → true incremental streaming |
| Live streaming through `runAgent` | 48 deltas over 6.4 s, first at ~1.8 s (was: nothing until the full turn finished) |
| Parallel tools | Trace showed `get_marketing_recommendations` completing **before** `search_products` — concurrent |
| Reset correctness | Client-reconstructed text === final answer, even with a pre-tool preamble |
| `npm run typecheck` / `npm run build` | Clean |
| `npm run test:agent` | All scenarios pass (search, personalization, navigate, checkout, grounding) |

**Net effect:** time-to-first-token drops from *the whole turn* (~5–8 s) to *~1.6–1.8 s* (the final round-trip's first token), and multi-search turns no longer serialize their Upstash queries.

## Deferred / not done

- **Prompt caching (`cache_control`)** on the system prompt + tool schemas — could cut input latency on multi-step turns, but only if the IBM/LiteLLM gateway forwards Anthropic `cache_control`. Needs a quick probe (`usage.cache_read_input_tokens`) before investing. Not implemented.
- The tool-decision round-trip(s) *before* the final answer still block (streaming cuts time-to-first-token, not total round-trips). A future "Searching…" status event during tool steps could improve perceived progress.

## Files changed

- `src/lib/agent/orchestrator.ts` — streaming (`stream()` + `finalMessage()`), `onTextDelta` + reset logic, parallel tool execution.
- `src/app/api/chat/route.ts` — live delta forwarding, removed fake `sleep`, empty-text fallback.
- `src/lib/store/useStore.ts` — honor the `reset` flag on `text` events.

_Deploy with `vercel --prod` after verification._
