# Agent Orchestrator — `runAgent` Flow

How the shopping agent turns one user message into a grounded reply, product
cards, and UI actions. Source: [`src/lib/agent/orchestrator.ts`](../src/lib/agent/orchestrator.ts).

## What `runAgent` is

`runAgent` handles **one chat turn**. Because Claude may need several tool calls
before it can answer, a single turn is a **loop** of back-and-forth requests with
the model — not one call. The loop runs until Claude stops asking for tools, or
hits the `MAX_STEPS = 6` safety cap.

```
You ──message──▶ runAgent
                    │  step 0: send messages → Claude: "use search_products"
                    │  step 1: send tool result → Claude: "use add_to_cart"
                    │  step 2: send tool result → Claude: final text (no tool) → STOP
                    ▼
              { responseText, products, productReasons, action, suggestions, toolCalls }
```

Text deltas stream out during the loop (via the optional `onTextDelta` callback);
everything else is returned once the loop ends.

## Inputs and outputs

**Input** — `AgentTurnInput`:

| Field | Meaning |
|---|---|
| `message` | The new user message for this turn. |
| `sessionId` | Identifies the cart + search history (in the `SessionStore`). |
| `history` | Prior conversation as simple `{role, content}` text turns (most recent last). |

**Output** — `AgentResult`:

| Field | Source |
|---|---|
| `responseText` | The last text block Claude produced (the conversational reply). |
| `products` | Side-channel: products surfaced this turn, accumulated + de-duped by id across tool calls, re-ordered to match the reply, then **capped at 12** one-per-family-first → renders as cards. |
| `productReasons` | Side-channel `id → "match" \| "personalized" \| "marketing" \| "popular" \| "fallback"` → drives the per-card badges ("Picked for you", Featured). |
| `action` | Side-channel `navigate` / `add_to_cart` / `checkout` → drives a UI side effect. |
| `suggestions` | Heuristic follow-up chips — **no extra LLM call** (`buildSuggestions`). |
| `toolCalls` | Full list of `{name, input}` — for debugging/observability. |

`runAgent` also takes an optional second argument, the streaming callback:

```ts
runAgent(input, onTextDelta?: (delta: string, opts: { reset: boolean }) => void)
```

`/api/chat` passes it to forward the reply's tokens to the browser as they're
generated (see §2). Omit it — as [`test-agent.ts`](../src/scripts/test-agent.ts)
does — and the turn simply runs to completion and returns.

## 1. The messages sent to the LLM

The `messages` array starts with any prior conversation plus the new user message:

```ts
const messages = [
  ...history,                               // [{role:"user",...},{role:"assistant",...}]
  { role: "user", content: input.message }, // the new turn
];
```

This array **grows on every loop iteration** — the key mechanism. The Messages
API is stateless, so each request re-sends the full conversation so far.

Each request (`anthropic.messages.stream` — see §2) sends four things **every step**:

- **`model`** — `getModel()` (`ANTHROPIC_MODEL`, default `claude-sonnet-5-5`).
- **`system`** — the grounded system prompt, rebuilt each step with a live **cart
  summary** (`cartSummaryText`), so Claude always knows what's in the cart.
- **`tools`** — the 8 tool schemas from `toolSchemas()` (name + description + JSON
  input schema). This is how Claude knows what it *can* call.
- **`messages`** — the growing conversation.

## 2. How the response is read & tools are called

Each step is a **stream**, not a single call. `anthropic.messages.stream(...)`
lets the final answer's tokens reach the browser as they're generated, while
`await stream.finalMessage()` still hands back the fully-assembled message so the
tool-handling logic below is identical to the non-streaming version:

```ts
const stream = anthropic.messages.stream({ model, max_tokens, system, tools, messages });
stream.on("error", () => {});          // no-op: real errors surface via finalMessage()'s rejection
if (onTextDelta) {
  let firstDeltaThisStep = true;
  stream.on("text", (delta) => {
    const reset = firstDeltaThisStep && forwardedTextInPriorStep;
    firstDeltaThisStep = false;
    onTextDelta(delta, { reset });     // → /api/chat emits {type:"text", delta, reset?}
  });
}
const response = await stream.finalMessage();
```

**The `reset` flag.** Claude sometimes emits a short "let me look that up"
preamble before calling a tool, and only the *last* text-emitting step is the real
answer. So the first delta of a **later** text segment is marked `reset: true`,
telling the client to clear the preamble and stream the final answer into a clean
bubble. The `forwardedTextInPriorStep` latch is what makes "later" mean "an
earlier step already forwarded text".

`response.content` is an **array of content blocks** — a mix of `text` and
`tool_use`. The loop handles both:

1. **Append the assistant reply verbatim** (including `tool_use` blocks). This
   must be preserved exactly, or the next request is invalid.
2. **Capture any text** — filter to `text` blocks. `responseText` is overwritten
   each step, so the **last** text the model produces wins (its final answer).
3. **Decide whether to continue:** if `stop_reason !== "tool_use"`, Claude is
   done → break. Otherwise it wants tools.
4. **Run this step's tools concurrently, then fold results back in order.** A step
   may batch several calls (e.g. one `search_products` per course). A sequential
   `for … await` loop paid the ~450 ms Upstash latency once *per call*, so two
   searches in one step cost ~900 ms; under `Promise.all` they overlap and cost
   ~450 ms. The results are still merged in the **original** order, because
   product accumulation must stay deterministic:

   ```ts
   const outcomes = await Promise.all(toolUses.map((call) => executeTool(call.name, call.input, ctx)));

   toolUses.forEach((call, i) => {
     const outcome = outcomes[i];
     collected.toolCalls.push({ name: call.name, input: call.input });   // observability
     if (outcome.products?.length) {
       for (const p of outcome.products) {
         // ACCUMULATE + de-dup by id — never replace: a multi-course turn's
         // products come from several searches and all of them are wanted.
         if (!collected.products.some((x) => x.id === p.id)) collected.products.push(p);
         const reason = outcome.productReasons?.[p.id];
         if (reason && !collected.reasons[p.id]) collected.reasons[p.id] = reason;  // first reason wins
       }
     }
     if (outcome.action) collected.action = outcome.action;   // last action of the turn wins
     toolResults.push({
       type: "tool_result",
       tool_use_id: call.id,        // must match the requesting tool_use block
       content: outcome.forModel,   // compact text fed back to Claude
       is_error: outcome.isError,
     });
   });
   ```

   `Promise.all` is safe here because `executeTool` **never throws** (bad args and
   missing products come back as `is_error` tool results), so no call can reject
   the batch. Session mutations are synchronous JS, so concurrent tools can't race
   on the cart in Node's single thread.

   "First reason wins" matters for badges: if a product arrives from a search as
   `match`/`personalized` and again from `get_marketing_recommendations` as
   `marketing`, it keeps the earlier, more specific reason.

   `executeTool` (in [`tools.ts`](../src/lib/agent/tools.ts)) validates args with
   Zod and runs the matching function against the data layer. Its `ToolOutcome`
   has **two channels**:
   - **`forModel`** — compact text returned to Claude as the `tool_result` (kept
     small to save tokens).
   - **`products` / `productReasons` / `action`** — a **side channel the model
     never sees**, collected for the UI (product cards, per-card badge reasons,
     navigate/checkout/add-to-cart side effects).

5. **Feed results back** as a **`user`-role message**, then loop. Now Claude sees
   its own tool calls *and* their results, and produces the next step.

### After the loop — ordering and capping the cards

Two passes turn the accumulated products into the grid:

```ts
const ordered = orderProductsByMention(collected.products, responseText);  // order.ts
const shown = capByFamily(ordered, MAX_PRODUCTS);                          // MAX_PRODUCTS = 12
```

- **`orderProductsByMention`** re-sorts so products the reply *names* come first,
  in the order named (main → sides → dessert), so the on-screen cards follow the
  recommendation the user just read. It never adds or drops products; un-named
  ones keep their relative order at the tail. See [`order.ts`](../src/lib/agent/order.ts)
  for the four-tier matching (full name → pack-stripped name → variant family →
  a token unique to that product).
- **`capByFamily`** then takes 12, spending the budget on **one product per
  variant family first** and only backfilling leftover slots with further variants.
  `recommendProducts` already caps variants *per search*, but a multi-course turn
  runs several searches and each contributes its own — without this pass a
  four-course answer spent most of its slots on pack-size duplicates (Burgers
  8-Pack *and* 16-Pack) and the sides and desserts the reply named got no card.

Order matters: ordering runs **before** capping, so a product the reply names
survives the cut.

Note `suggestions` are built from `ordered` (every accumulated product), not from
the capped `shown` — the follow-up chips can reference an item that didn't win a
card slot.

## 3. The response returned

When the loop ends, `runAgent` returns the `AgentResult` described above:
`responseText` (final text), `products` + `action` (side-channel for the UI),
`suggestions` (heuristic chips), and `toolCalls` (debug trace).

## Worked example — "Add the Grill Master Collection to my cart"

Watch the `messages` array grow across steps:

```
── Step 0 request ──
system:   "...Current cart: empty"
tools:    [search_products, add_to_cart, ...8]
messages: [ {user: "Add the Grill Master Collection to my cart"} ]

Claude replies: [ tool_use search_products({query:"Grill Master Collection"}) ]   stop_reason=tool_use
  → executeTool runs vector search; forModel = JSON of results; products = [Grill Master...]
  messages now: [ user, assistant(tool_use), user(tool_result) ]

── Step 1 request ── (same system/tools, longer messages)
Claude replies: [ tool_use add_to_cart({productId:"prod_013"}) ]   stop_reason=tool_use
  → executeTool adds to cart; action = {type:"add_to_cart", payload:{...}}
  messages now: [ user, assistant, user, assistant(tool_use), user(tool_result) ]

── Step 2 request ──
Claude replies: [ text "The Grill Master Collection ($149.99) has been added..." ]   stop_reason=end_turn
  → not tool_use → BREAK
```

Returns: `responseText` = that sentence, `products` = [Grill Master Collection],
`action` = `add_to_cart`, `toolCalls` = `[search_products, add_to_cart]`.

## Design notes

- **Why text is overwritten, not concatenated:** Claude usually emits text only
  on its final step; mid-loop steps are mostly pure `tool_use`. Keeping the last
  text yields the final answer and drops any mid-loop chatter (intentional).
- **Streaming:** the reply's tokens reach the browser **as the model generates
  them** — each step streams, and text deltas are forwarded live through
  `onTextDelta` (§2). The `/api/chat` route emits them as `{type:"text", delta,
  reset?}` NDJSON events and still sends `products` / `productReasons` / `action`
  / `suggestions` as a structured `meta` trailer once the loop finishes. What
  streaming does *not* remove is the tool-decision round-trip(s) before the final
  answer, so it helps only as much as the answer takes to generate. On a turn
  that searches, the first token waits for two gateway round-trips (measured
  median ~6–7 s on 2026-12-01, vs ~1 s when no tool is called) and the answer then
  arrives within ~0.3 s. See [latency-optimization.md](latency-optimization.md).
- **Grounding:** tools are the only way to reference real products; `executeTool`
  never throws (invalid args / missing products come back as `tool_result`
  errors), so the model can recover instead of fabricating.
- **Safety/cost bounds:** `MAX_STEPS = 6` caps runaway loops; `MAX_TOKENS = 800`
  caps each reply.

## Related files

- [`src/lib/agent/orchestrator.ts`](../src/lib/agent/orchestrator.ts) — this loop
- [`src/lib/agent/tools.ts`](../src/lib/agent/tools.ts) — 8 tools + `executeTool`
- [`src/lib/agent/prompts.ts`](../src/lib/agent/prompts.ts) — grounded system prompt
- [`src/lib/agent/recommend.ts`](../src/lib/agent/recommend.ts) — search + personalization + marketing injection
- [`src/lib/agent/order.ts`](../src/lib/agent/order.ts) — `orderProductsByMention` (cards follow the reply)
- [`src/lib/agent/llm.ts`](../src/lib/agent/llm.ts) — gateway client factory
- [`src/scripts/test-agent.ts`](../src/scripts/test-agent.ts) — end-to-end verification
