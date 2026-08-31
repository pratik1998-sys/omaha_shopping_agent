// The 8 agent tools (architecture "Agent Function Definitions"), each with a
// Zod schema for runtime validation, a JSON schema for Claude, and an executor
// that maps to the Phase 2 data layer. Executors return:
//   - forModel: compact text fed back to Claude as the tool_result
//   - products/action: side-channel data the orchestrator surfaces to the UI
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import type { AgentAction, Product } from "../types";
import { getCategoryById, getMarketingPool, getProductById } from "../db/products";
import { sessionStore } from "../db/session";
import { trace } from "../debug";
import { recommendProducts, type RecReason } from "./recommend";

export interface ToolContext {
  sessionId: string;
}

export interface ToolOutcome {
  forModel: string;
  isError?: boolean;
  products?: Product[];
  /** Why each product was surfaced (id → reason), for UI badges. */
  productReasons?: Record<string, RecReason>;
  action?: AgentAction;
}

export interface AgentTool {
  name: string;
  description: string;
  inputSchema: Anthropic.Tool["input_schema"];
  run(input: unknown, ctx: ToolContext): Promise<ToolOutcome>;
}

const CATEGORY_IDS = ["beef", "pork", "seafood", "poultry", "sides", "gifts", "seasonal"] as const;

const navUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

/** Compact product view fed back to the model (keeps tool_result tokens small). */
function brief(p: Product, extra: Record<string, unknown> = {}) {
  return { id: p.id, name: p.name, price: p.price, category: p.category, rating: p.rating, inStock: p.inStock, ...extra };
}

function cartSummary(sessionId: string) {
  const cart = sessionStore.getCart(sessionId);
  const count = cart.reduce((n, i) => n + i.quantity, 0);
  const total = Number(cart.reduce((s, i) => s + i.product.price * i.quantity, 0).toFixed(2));
  return { count, total };
}

// --- Schemas (hoisted so z.infer types the executors automatically) ---------

const searchSchema = z.object({
  query: z.string().min(1),
  category: z.enum(CATEGORY_IDS).optional(),
  subcategory: z.string().min(1).optional(),
  minPrice: z.number().optional(),
  maxPrice: z.number().optional(),
  limit: z.number().int().positive().max(12).optional(),
});
const productIdSchema = z.object({ productId: z.string().min(1) });
const addToCartSchema = z.object({ productId: z.string().min(1), quantity: z.number().int().positive().max(99).optional() });
const categoryIdSchema = z.object({ categoryId: z.enum(CATEGORY_IDS) });
const emptySchema = z.object({});
const marketingSchema = z.object({ context: z.string().optional() });

// --- Tools ------------------------------------------------------------------

const searchProducts: AgentTool = {
  name: "search_products",
  description:
    "Search the product catalog by natural-language query using semantic search. Use this whenever the user is looking for products, ideas, or recommendations. Search in FOOD terms (cuts, dishes, courses) — the catalog is indexed by what a product is, not by who it's for. Returns a ranked list; items may be tagged reason:'marketing' (a promotional item you may mention naturally), reason:'personalized' (boosted from the user's recent interests), or reason:'fallback' (no confident match — treat as approximate and say so).",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "Food-oriented search terms, e.g. 'burgers sliders hot dogs' or 'steaks for a bbq party'" },
      category: { type: "string", enum: [...CATEGORY_IDS], description: "Optional category filter" },
      subcategory: {
        type: "string",
        description:
          "Optional subcategory filter for targeting one course, e.g. 'Desserts', 'Comfort Sides', 'Appetizers', 'Steaks', 'Ground Beef', 'Chicken'",
      },
      minPrice: { type: "number", description: "Optional minimum price" },
      maxPrice: { type: "number", description: "Optional maximum price" },
      limit: { type: "number", description: "Max results (default 9)" },
    },
    required: ["query"],
  },
  async run(input, ctx) {
    const { query, category, subcategory, minPrice, maxPrice, limit } = searchSchema.parse(input);
    const recs = await recommendProducts(query, {
      sessionId: ctx.sessionId,
      filters: { category, subcategory, minPrice, maxPrice, inStockOnly: true },
      // Default high enough that one search + the injected marketing item fills
      // the ~10-card grid; the model may still override (schema caps at 12).
      limit: limit ?? 9,
    });
    const products = recs.map((r) => r.product);
    sessionStore.recordSearch(ctx.sessionId, {
      query,
      resultsShown: products.map((p) => p.id),
      resultsClicked: [],
      addedToCart: [],
    });
    if (products.length === 0) {
      return { forModel: JSON.stringify({ results: [], note: "No products found." }) };
    }
    const productReasons = Object.fromEntries(recs.map((r) => [r.product.id, r.reason]));
    // Retrieval had no confident semantic match and fell back to keyword overlap.
    // Tell the model so it frames these as approximate rather than as the answer.
    const isApproximate = recs.some((r) => r.reason === "fallback");
    return {
      forModel: JSON.stringify({
        results: recs.map((r) => brief(r.product, { reason: r.reason })),
        ...(isApproximate
          ? { note: "No strong match for this query — these are keyword-related suggestions. Tell the user you don't have an exact match and offer these as the closest options." }
          : {}),
      }),
      products,
      productReasons,
    };
  },
};

const getProductDetails: AgentTool = {
  name: "get_product_details",
  description:
    "Get full details (description, price, rating, cooking instructions, nutrition) for a specific product by id. Use when the user asks to know more about a particular item.",
  inputSchema: {
    type: "object",
    properties: { productId: { type: "string", description: "Product id, e.g. prod_013" } },
    required: ["productId"],
  },
  async run(input) {
    const { productId } = productIdSchema.parse(input);
    const product = getProductById(productId);
    if (!product) {
      return { forModel: `No product with id "${productId}". Use search_products to find valid ids.`, isError: true };
    }
    return {
      forModel: JSON.stringify({
        ...brief(product),
        description: product.longDescription,
        tags: product.tags,
        useCases: product.useCases,
        cookingInstructions: product.cookingInstructions ?? null,
        servings: product.servings ?? null,
        reviewsCount: product.reviewsCount,
      }),
      products: [product],
    };
  },
};

const addToCart: AgentTool = {
  name: "add_to_cart",
  description:
    "Add a product to the user's cart by id. Resolve references like 'the ribeye' or 'the second one' to a product id from the most recent search results before calling. Confirm the addition naturally afterwards.",
  inputSchema: {
    type: "object",
    properties: {
      productId: { type: "string", description: "Product id to add" },
      quantity: { type: "number", description: "Quantity (default 1)" },
    },
    required: ["productId"],
  },
  async run(input, ctx) {
    const { productId, quantity } = addToCartSchema.parse(input);
    const product = getProductById(productId);
    if (!product) {
      return { forModel: `No product with id "${productId}". Search first to get a valid id.`, isError: true };
    }
    const qty = quantity ?? 1;
    sessionStore.addToCart(ctx.sessionId, product, qty);
    const summary = cartSummary(ctx.sessionId);
    return {
      forModel: JSON.stringify({ added: { id: product.id, name: product.name, quantity: qty, price: product.price }, cart: summary }),
      products: [product],
      action: {
        type: "add_to_cart",
        payload: { productId: product.id, name: product.name, quantity: qty, cartCount: summary.count, cartTotal: summary.total },
      },
    };
  },
};

const navigateToProduct: AgentTool = {
  name: "navigate_to_product",
  description: "Open a product's detail page. Use when the user asks to view or go to a specific product page.",
  inputSchema: {
    type: "object",
    properties: { productId: { type: "string", description: "Product id" } },
    required: ["productId"],
  },
  async run(input) {
    const { productId } = productIdSchema.parse(input);
    const product = getProductById(productId);
    if (!product) return { forModel: `No product with id "${productId}".`, isError: true };
    const path = `/product/${product.id}`;
    return {
      forModel: JSON.stringify({ navigatingTo: path, product: product.name }),
      products: [product],
      action: { type: "navigate", payload: { url: `${navUrl}${path}`, path, label: product.name } },
    };
  },
};

const navigateToCategory: AgentTool = {
  name: "navigate_to_category",
  description: "Open a category page. Use when the user asks to browse or go to a category.",
  inputSchema: {
    type: "object",
    properties: { categoryId: { type: "string", enum: [...CATEGORY_IDS], description: "Category id" } },
    required: ["categoryId"],
  },
  async run(input) {
    const { categoryId } = categoryIdSchema.parse(input);
    const category = getCategoryById(categoryId);
    if (!category) return { forModel: `No category "${categoryId}".`, isError: true };
    const path = `/category/${category.id}`;
    return {
      forModel: JSON.stringify({ navigatingTo: path, category: category.name }),
      action: { type: "navigate", payload: { url: `${navUrl}${path}`, path, label: category.name } },
    };
  },
};

const navigateToCheckout: AgentTool = {
  name: "navigate_to_checkout",
  description: "Start the checkout flow. Use when the user is ready to check out or pay.",
  inputSchema: { type: "object", properties: {}, required: [] },
  async run(input, ctx) {
    emptySchema.parse(input);
    const summary = cartSummary(ctx.sessionId);
    const path = `/checkout`;
    return {
      forModel: JSON.stringify({ navigatingTo: path, cart: summary }),
      action: { type: "checkout", payload: { url: `${navUrl}${path}`, path, cartCount: summary.count, cartTotal: summary.total } },
    };
  },
};

const getSearchHistory: AgentTool = {
  name: "get_search_history",
  description:
    "Retrieve the user's recent search history and recently-browsed categories for personalization. Use to tailor recommendations (e.g. suggest surf & turf to someone who viewed seafood then steak).",
  inputSchema: { type: "object", properties: {}, required: [] },
  async run(input, ctx) {
    emptySchema.parse(input);
    const session = sessionStore.get(ctx.sessionId);
    const recentQueries = (session?.searchHistory ?? []).slice(-5).map((s) => s.query);
    const recentCategories = sessionStore.getRecentCategories(ctx.sessionId).slice(0, 5);
    return { forModel: JSON.stringify({ recentQueries, recentCategories }) };
  },
};

const getMarketingRecommendations: AgentTool = {
  name: "get_marketing_recommendations",
  description:
    "Get promotional / featured products relevant to a context (category or theme). Use to surface a deal or seasonal special when it fits the conversation.",
  inputSchema: {
    type: "object",
    properties: { context: { type: "string", description: "Current category or theme, e.g. 'beef' or 'holiday'" } },
    required: [],
  },
  async run(input) {
    const { context } = marketingSchema.parse(input);
    const ctx = (context ?? "").toLowerCase();
    const validCategory = (CATEGORY_IDS as readonly string[]).includes(ctx) ? ctx : undefined;
    const pool = getMarketingPool({ category: validCategory, tags: context ? [context] : [] }).slice(0, 3);
    return {
      forModel: JSON.stringify({ featured: pool.map((p) => brief(p, { isMarketingFeatured: true })) }),
      products: pool,
      productReasons: Object.fromEntries(pool.map((p) => [p.id, "marketing" as RecReason])),
    };
  },
};

export const AGENT_TOOLS: AgentTool[] = [
  searchProducts,
  getProductDetails,
  addToCart,
  navigateToProduct,
  navigateToCategory,
  navigateToCheckout,
  getSearchHistory,
  getMarketingRecommendations,
];

const TOOLS_BY_NAME = new Map(AGENT_TOOLS.map((t) => [t.name, t]));

/** Tool schemas in the shape the Anthropic SDK expects. */
export function toolSchemas(): Anthropic.Tool[] {
  return AGENT_TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema }));
}

/** Validate + execute a tool by name, never throwing — errors come back as tool results. */
export async function executeTool(name: string, input: unknown, ctx: ToolContext): Promise<ToolOutcome> {
  const tool = TOOLS_BY_NAME.get(name);
  if (!tool) return { forModel: `Unknown tool "${name}".`, isError: true };
  try {
    trace("tools", `4. execute ${name}`, input);
    const outcome = await tool.run(input, ctx);
    trace("tools", `4. → ${name} done`, {
      products: outcome.products?.length ?? 0,
      action: outcome.action?.type ?? null,
      isError: outcome.isError ?? false,
    });
    return outcome;
  } catch (err) {
    if (err instanceof z.ZodError) {
      return { forModel: `Invalid arguments for ${name}: ${err.issues.map((i) => i.message).join("; ")}`, isError: true };
    }
    return { forModel: `Error running ${name}: ${err instanceof Error ? err.message : String(err)}`, isError: true };
  }
}
