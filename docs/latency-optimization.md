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

## Results (measured July 2026; model not recorded, then-default `claude-sonnet-4-6`)

> The first-token figures in this section did **not** reproduce when re-measured on
> 2026-12-01 — see [Re-measurement](#re-measurement-2026-12-01) below.

| Check | Result |
|---|---|
| Gateway SSE streaming probe | Headers 1.4 s · **first token 1.6 s** · last 4.9 s · spread 3.3 s → true incremental streaming |
| Live streaming through `runAgent` | 48 deltas over 6.4 s, first at ~1.8 s (was: nothing until the full turn finished) |
| Parallel tools | Trace showed `get_marketing_recommendations` completing **before** `search_products` — concurrent |
| Reset correctness | Client-reconstructed text === final answer, even with a pre-tool preamble |
| `npm run typecheck` / `npm run build` | Clean |
| `npm run test:agent` | All scenarios pass (search, personalization, navigate, checkout, grounding) |

**Net effect (July 2026):** time-to-first-token dropped from *the whole turn* (~5–8 s) to *~1.6–1.8 s* (the final round-trip's first token), and multi-search turns no longer serialize their Upstash queries. The parallel-tools part still holds; the first-token figure does not (below).

## Re-measurement (2026-12-01)

The July first-token figure did not reproduce, so the streaming path was re-timed on a local production build (`next build && next start`) against the org gateway on `claude-sonnet-5-5` (the model now deployed), using the live Upstash index. Ad-hoc client (not committed to the repo): 10 distinct prompts per case in round-robin order, a fresh session per turn, 3 warm-ups discarded.

| Turn type | n | First token, median (min–max) | p90 | Whole turn, median |
|---|---|---|---|---|
| No tools called | 10 | 0.98 s (0.38–1.78) | 1.53 s | 2.16 s |
| Search (2–6 `search_products` calls) | 10 | 6.92 s (4.66–9.31) | 8.06 s | 7.22 s |
| Multi-course (3–4 searches) | 10 | 6.59 s (5.85–9.68) | 7.43 s | 6.82 s |

Findings:

- **No-tool turns** reach the first token in ~1 s and stream incrementally (a 43-delta reply spread over ~1.3 s in 24 network chunks).
- **Tool turns** wait ~6.6–6.9 s for the first token, and the answer then arrives within roughly 0.3 s of it (47 deltas in ~0.24 s, 6 network chunks, in the one turn examined closely). Streaming works, but there is little left to stream by the time the first token appears, so it saves only ~0.3 s here. Whether the answer is simply generated quickly or buffered upstream was not investigated.
- **Where the time goes.** A bare gateway call that decides which tools to call (real system prompt + 8 tool schemas, no app code) had its first stream event at a median 1.08 s and completed at a median 2.75 s (1.59–4.26 s, n=10); it grows with the number of tool calls the model writes out. A tool turn needs a second round-trip after the search results, so the gateway accounts for a large share of the total; the remainder is not attributed. The server trace showed 1 gateway round-trip for no-tool turns and 2 for tool turns (11 turns).
- **Prompt cache.** Every gateway response reported `cache_read_input_tokens` = 2,803 (system prompt + tool schemas) with no `cache_control` sent by the app, so that prefix is already cached upstream.
- **Repeated prompts are misleading.** Re-sending one identical prompt gave a 2.58 s median first token (n=6) against 6.92 s for distinct prompts, and a first sample built from repeats looked about 2× faster than reality. Always use distinct prompts when benchmarking.
- **Drift.** First-token latency on search turns rose from ≈4.7 s (round 1) to ≈9.3 s (round 10), plausibly gateway load; one identical-prompt run took 15.6 s.
- **Not measured:** a deployed Vercel instance (same model, different network path), the earlier `claude-sonnet-4-6` on the current gateway, concurrent users, or Upstash latency (the ~450 ms figure above is from July).

## Deferred / not done

- **Prompt caching (`cache_control`)** — the probe is done (see Re-measurement): the gateway already serves the ~2.8k-token system prompt + tool-schema prefix from cache without the app sending `cache_control`. Explicit `cache_control` is unlikely to help; the remaining cost is output tokens and the second round-trip. Not implemented, and probably not worth it.
- **The tool-decision round-trip before the answer** still blocks, and on tool turns streaming saves only ~0.3 s. The user sees bare typing dots for ~5–9 s. A "Searching…" status event during tool steps is the cheapest perceived-latency fix — **not implemented**.
- **Capping parallel searches** (the model issued up to 6 in one step) or using a lighter model for the tool-decision step would shorten the decision round-trip, but both change agent behaviour, so they need a product decision first.

## Files changed

- `src/lib/agent/orchestrator.ts` — streaming (`stream()` + `finalMessage()`), `onTextDelta` + reset logic, parallel tool execution.
- `src/app/api/chat/route.ts` — live delta forwarding, removed fake `sleep`, empty-text fallback.
- `src/lib/store/useStore.ts` — honor the `reset` flag on `text` events.

_Deploy with `vercel --prod` after verification._
