// Agent orchestrator: runs the Claude tool-use loop against the org gateway,
// routes tool calls to executors, and collects UI side-channel data.
import type Anthropic from "@anthropic-ai/sdk";
import type { AgentAction, Product } from "../types";
import { productFamily } from "../db/products";
import { sessionStore } from "../db/session";
import { trace } from "../debug";
import { getAnthropic, getModel } from "./llm";
import { orderProductsByMention } from "./order";
import { systemPrompt } from "./prompts";
import { executeTool, toolSchemas, type ToolContext } from "./tools";
import type { RecReason } from "./recommend";

const MAX_STEPS = 6;
const MAX_TOKENS = 800;
/** Max product cards surfaced to the UI grid per turn. Sized so a multi-course
 * answer (mains + sides + dessert, each from its own search) isn't truncated. */
const MAX_PRODUCTS = 12;

export interface AgentTurnInput {
  message: string;
  sessionId: string;
  /** Prior conversation as simple text turns (most recent last). */
  history?: { role: "user" | "assistant"; content: string }[];
}

export interface AgentResult {
  responseText: string;
  products: Product[];
  /** Why each surfaced product was shown (id → reason), for UI badges. */
  productReasons: Record<string, RecReason>;
  action?: AgentAction;
  suggestions: string[];
  toolCalls: { name: string; input: unknown }[];
}

function cartSummaryText(sessionId: string): string | undefined {
  const cart = sessionStore.getCart(sessionId);
  if (cart.length === 0) return undefined;
  const count = cart.reduce((n, i) => n + i.quantity, 0);
  const total = cart.reduce((s, i) => s + i.product.price * i.quantity, 0).toFixed(2);
  const items = cart.map((i) => `${i.quantity}× ${i.product.name}`).join(", ");
  return `${count} item${count === 1 ? "" : "s"} ($${total}): ${items}`;
}

/**
 * Spend the card budget on distinct products: one per variant family first, then
 * fill any leftover slots with further variants, preserving the incoming order
 * within each pass.
 *
 * recommendProducts caps variants per search, but a multi-course turn runs several
 * searches and each contributes its own — so without this, a 4-course answer spent
 * most of its slots on pack-size duplicates (Burgers 8-Pack *and* 16-Pack, …) and
 * the sides and desserts the reply named never got a card.
 */
function capByFamily(products: Product[], limit: number): Product[] {
  const firstOfFamily: Product[] = [];
  const extraVariants: Product[] = [];
  const seen = new Set<string>();
  for (const p of products) {
    const family = productFamily(p);
    if (seen.has(family)) extraVariants.push(p);
    else {
      seen.add(family);
      firstOfFamily.push(p);
    }
  }
  return [...firstOfFamily, ...extraVariants].slice(0, limit);
}

/** Lightweight, no-extra-LLM-call follow-up suggestions based on turn context. */
function buildSuggestions(products: Product[], action: AgentAction | undefined, sessionId: string): string[] {
  const out: string[] = [];
  if (products.length > 0 && (!action || action.type === "navigate")) {
    out.push(`Tell me more about the ${products[0].name}`);
    out.push(`Add the ${products[0].name} to my cart`);
  }
  if (sessionStore.getCart(sessionId).length > 0) out.push("I'm ready to check out");
  if (out.length < 3) out.push("What pairs well with this?");
  return out.slice(0, 3);
}

export async function runAgent(
  input: AgentTurnInput,
  /** Called with each text delta of the reply as the model streams it. `reset`
   * = true means this delta starts a new segment that supersedes any text
   * already shown (e.g. a pre-tool preamble → the final answer). */
  onTextDelta?: (delta: string, opts: { reset: boolean }) => void,
): Promise<AgentResult> {
  const ctx: ToolContext = { sessionId: input.sessionId };
  const anthropic = getAnthropic();
  const tools = toolSchemas();

  const messages: Anthropic.MessageParam[] = [
    ...(input.history ?? []).map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: input.message },
  ];

  const collected: {
    products: Product[];
    reasons: Record<string, RecReason>;
    action?: AgentAction;
    toolCalls: { name: string; input: unknown }[];
  } = {
    products: [],
    reasons: {},
    toolCalls: [],
  };
  let responseText = "";
  // Whether an earlier step already streamed text to the client (so the next
  // text-emitting step knows to reset the bubble rather than append).
  let forwardedTextInPriorStep = false;

  trace("agent", "3. runAgent() start", { message: input.message, sessionId: input.sessionId });

  for (let step = 0; step < MAX_STEPS; step++) {
    trace("agent", `3.${step}a → LLM request`, { step, messages: messages.length, model: getModel() });

    // Stream the model's output so the final answer's tokens reach the UI as
    // they're generated (time-to-first-token instead of whole-turn latency).
    const stream = anthropic.messages.stream({
      model: getModel(),
      max_tokens: MAX_TOKENS,
      system: systemPrompt({ cartSummary: cartSummaryText(input.sessionId) }),
      tools,
      messages,
    });
    // Errors surface via finalMessage() rejection below; this no-op listener
    // just prevents an unhandled 'error' event from throwing.
    stream.on("error", () => {});
    if (onTextDelta) {
      let firstDeltaThisStep = true;
      stream.on("text", (delta) => {
        const reset = firstDeltaThisStep && forwardedTextInPriorStep;
        firstDeltaThisStep = false;
        onTextDelta(delta, { reset });
      });
    }
    const response = await stream.finalMessage();

    const toolUseNames = response.content.filter((b) => b.type === "tool_use").map((b) => (b as Anthropic.ToolUseBlock).name);
    trace("agent", `3.${step}b ← LLM response`, { step, stop_reason: response.stop_reason, toolCalls: toolUseNames });

    messages.push({ role: "assistant", content: response.content });

    // Accumulate any text the model produced this step (the last text-emitting
    // step wins — a pre-tool preamble is superseded by the final answer).
    const stepText = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    if (stepText) {
      responseText = stepText;
      forwardedTextInPriorStep = true;
    }

    if (response.stop_reason !== "tool_use") break;

    // Run this step's tool calls concurrently (independent I/O), then fold the
    // results back IN ORDER so product accumulation stays deterministic:
    // de-duped by id (search results first, then featured/detail items), with
    // the first reason for an id winning (match/personalized before a marketing dup).
    const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const outcomes = await Promise.all(toolUses.map((call) => executeTool(call.name, call.input, ctx)));
    const toolResults: Anthropic.ToolResultBlockParam[] = [];

    toolUses.forEach((call, i) => {
      const outcome = outcomes[i];
      collected.toolCalls.push({ name: call.name, input: call.input });
      if (outcome.products?.length) {
        for (const p of outcome.products) {
          if (!collected.products.some((x) => x.id === p.id)) collected.products.push(p);
          const reason = outcome.productReasons?.[p.id];
          if (reason && !collected.reasons[p.id]) collected.reasons[p.id] = reason;
        }
      }
      if (outcome.action) collected.action = outcome.action;
      toolResults.push({
        type: "tool_result",
        tool_use_id: call.id,
        content: outcome.forModel,
        is_error: outcome.isError,
      });
    });

    messages.push({ role: "user", content: toolResults });
  }

  // Re-order the surfaced products to follow the order the model names them in
  // its reply (main → sides → dessert, etc.), so the grid matches the prose.
  // Named items float to the top and survive the cap; un-named items trail.
  const ordered = orderProductsByMention(collected.products, responseText);
  const shown = capByFamily(ordered, MAX_PRODUCTS);

  // Per-turn breakdown of where each shown card came from (search match,
  // history-personalized, injected marketing, popular fallback; "other" =
  // a product surfaced via detail/cart/nav, which carries no search reason).
  const sources = shown.reduce<Record<string, number>>((acc, p) => {
    const r = collected.reasons[p.id] ?? "other";
    acc[r] = (acc[r] ?? 0) + 1;
    return acc;
  }, {});

  trace("agent", "5. loop complete", {
    products: shown.length,
    sources,
    action: collected.action?.type ?? null,
    tools: collected.toolCalls.map((t) => t.name),
  });

  return {
    responseText: responseText.trim(),
    products: shown,
    productReasons: collected.reasons,
    action: collected.action,
    suggestions: buildSuggestions(ordered, collected.action, input.sessionId),
    toolCalls: collected.toolCalls,
  };
}
