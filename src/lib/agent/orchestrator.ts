// Agent orchestrator: runs the Claude tool-use loop against the org gateway,
// routes tool calls to executors, and collects UI side-channel data.
import type Anthropic from "@anthropic-ai/sdk";
import type { AgentAction, Product } from "../types";
import { sessionStore } from "../db/session";
import { trace } from "../debug";
import { getAnthropic, getModel } from "./llm";
import { orderProductsByMention } from "./order";
import { systemPrompt } from "./prompts";
import { executeTool, toolSchemas, type ToolContext } from "./tools";
import type { RecReason } from "./recommend";

const MAX_STEPS = 6;
const MAX_TOKENS = 800;
/** Max product cards surfaced to the UI grid per turn. */
const MAX_PRODUCTS = 10;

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

export async function runAgent(input: AgentTurnInput): Promise<AgentResult> {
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

  trace("agent", "3. runAgent() start", { message: input.message, sessionId: input.sessionId });

  for (let step = 0; step < MAX_STEPS; step++) {
    trace("agent", `3.${step}a → LLM request`, { step, messages: messages.length, model: getModel() });
    const response = await anthropic.messages.create({
      model: getModel(),
      max_tokens: MAX_TOKENS,
      system: systemPrompt({ cartSummary: cartSummaryText(input.sessionId) }),
      tools,
      messages,
    });

    const toolUseNames = response.content.filter((b) => b.type === "tool_use").map((b) => (b as Anthropic.ToolUseBlock).name);
    trace("agent", `3.${step}b ← LLM response`, { step, stop_reason: response.stop_reason, toolCalls: toolUseNames });

    messages.push({ role: "assistant", content: response.content });

    // Accumulate any text the model produced this step.
    const stepText = response.content
      .filter((b): b is Anthropic.TextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    if (stepText) responseText = stepText;

    if (response.stop_reason !== "tool_use") break;

    const toolUses = response.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
    const toolResults: Anthropic.ToolResultBlockParam[] = [];

    for (const call of toolUses) {
      collected.toolCalls.push({ name: call.name, input: call.input });
      const outcome = await executeTool(call.name, call.input, ctx);
      // Accumulate products across tool calls in order, de-duped by id, so the
      // UI cards reflect everything surfaced this turn (search results first,
      // then any extra featured/detail items) rather than just the last call.
      if (outcome.products?.length) {
        for (const p of outcome.products) {
          if (!collected.products.some((x) => x.id === p.id)) collected.products.push(p);
          // First reason for an id wins (search 'match'/'personalized' before a later 'marketing' dup).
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
    }

    messages.push({ role: "user", content: toolResults });
  }

  // Re-order the surfaced products to follow the order the model names them in
  // its reply (main → sides → dessert, etc.), so the grid matches the prose.
  // Named items float to the top and survive the cap; un-named items trail.
  const ordered = orderProductsByMention(collected.products, responseText);
  const shown = ordered.slice(0, MAX_PRODUCTS);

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
