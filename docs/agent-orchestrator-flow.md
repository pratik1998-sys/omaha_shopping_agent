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
              { responseText, products, action, suggestions, toolCalls }
```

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
| `products` | Side-channel: products surfaced this turn, accumulated + de-duped across tool calls (search-first) → renders as cards (capped at 8). |
| `action` | Side-channel `navigate` / `add_to_cart` / `checkout` → drives a UI side effect. |
| `suggestions` | Heuristic follow-up chips — **no extra LLM call** (`buildSuggestions`). |
| `toolCalls` | Full list of `{name, input}` — for debugging/observability. |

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

Each request (`anthropic.messages.create`) sends four things **every step**:

- **`model`** — `getModel()` (the gateway's `claude-sonnet-4-6`).
- **`system`** — the grounded system prompt, rebuilt each step with a live **cart
  summary** (`cartSummaryText`), so Claude always knows what's in the cart.
- **`tools`** — the 8 tool schemas from `toolSchemas()` (name + description + JSON
  input schema). This is how Claude knows what it *can* call.
- **`messages`** — the growing conversation.

## 2. How the response is read & tools are called

Claude's reply (`response.content`) is an **array of content blocks** — a mix of
`text` blocks and `tool_use` blocks. The loop handles both:

1. **Append the assistant reply verbatim** (including `tool_use` blocks). This
   must be preserved exactly, or the next request is invalid.
2. **Capture any text** — filter to `text` blocks. `responseText` is overwritten
   each step, so the **last** text the model produces wins (its final answer).
3. **Decide whether to continue:** if `stop_reason !== "tool_use"`, Claude is
   done → break. Otherwise it wants tools.
4. **Execute each requested tool:**

   ```ts
   for (const call of toolUses) {
     collected.toolCalls.push({ name: call.name, input: call.input }); // observability
     const outcome = await executeTool(call.name, call.input, ctx);     // run the real fn
     if (outcome.products?.length) collected.products = outcome.products; // UI side-channel
     if (outcome.action) collected.action = outcome.action;
     toolResults.push({
       type: "tool_result",
       tool_use_id: call.id,        // must match the requesting tool_use block
       content: outcome.forModel,   // compact text fed back to Claude
       is_error: outcome.isError,
     });
   }
   ```

   `executeTool` (in [`tools.ts`](../src/lib/agent/tools.ts)) validates args with
   Zod and runs the matching function against the data layer. Its `ToolOutcome`
   has **two channels**:
   - **`forModel`** — compact text returned to Claude as the `tool_result` (kept
     small to save tokens).
   - **`products` / `action`** — a **side channel the model never sees**, collected
     for the UI (product cards, navigate/checkout/add-to-cart side effects).

5. **Feed results back** as a **`user`-role message**, then loop. Now Claude sees
   its own tool calls *and* their results, and produces the next step.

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
- **Streaming:** this version runs the loop fully, then returns. The Phase 4
  `/api/chat` route streams the final `responseText` to the browser and sends
  `products` / `action` as a structured trailer.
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
- [`src/lib/agent/llm.ts`](../src/lib/agent/llm.ts) — gateway client factory
- [`src/scripts/test-agent.ts`](../src/scripts/test-agent.ts) — end-to-end verification
