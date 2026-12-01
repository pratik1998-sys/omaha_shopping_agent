# Omaha Steaks Shopping Agent — Architecture Design (as built)

> **Status:** This document describes the **POC as actually implemented and deployed** (not the original pre-build plan). It is the engineering source of truth. A condensed, decision-maker-oriented version lives in [architecture_client.md](architecture_client.md).

## Executive Summary

An AI-powered shopping agent for Omaha Steaks that lets customers discover products, add to cart, navigate the site, and receive personalized + promotional suggestions — all through natural-language chat. The solution uses a **hybrid approach: RAG (Retrieval-Augmented Generation) for semantic product discovery + LLM tool-calling for actionable e-commerce operations**.

The POC is live on Vercel, runs on **Claude Sonnet 5.5 through the organization's Anthropic-native LLM gateway**, retrieves over a **hosted vector database (Upstash Vector)**, and has been stress-tested at a **1,000-product catalog**. Every POC-grade choice sits behind a **provider interface**, so the path to production is a set of localized, single-file swaps rather than a rewrite.

## Solution Architecture Overview

```mermaid
graph TB
    subgraph "Frontend Layer (Next.js / React / Zustand)"
        UI[Chat UI]
        ProductGrid[Product Display Grid]
        Cart[Cart Sidebar]
    end

    subgraph "Backend Layer (Next.js Route Handlers, Node runtime)"
        ChatAPI[/api/chat — NDJSON stream/]
        RestAPI[/api/products, /api/cart, /api/session/]
        AgentOrch[Agent Orchestrator — tool-use loop]
        Recommend[recommendProducts — rank + personalize + marketing]
    end

    subgraph "AI Layer"
        LLM[Claude Sonnet 5.5 via org Anthropic gateway]
        VectorDB[(Upstash Vector — built-in embeddings)]
    end

    subgraph "Data Layer"
        Catalog[Product Catalog JSON — record store]
        Session[In-memory Session Store + localStorage mirror]
    end

    UI --> ChatAPI
    ProductGrid --> RestAPI
    Cart --> RestAPI

    ChatAPI --> AgentOrch
    AgentOrch --> LLM
    AgentOrch --> Recommend
    AgentOrch --> Session

    Recommend --> VectorDB
    VectorDB -->|matching product IDs| Recommend
    Recommend -->|hydrate by ID| Catalog
```

**Key flow:** the LLM never touches embeddings directly. It calls a `search_products` tool; the orchestrator runs `recommendProducts`, which queries Upstash (Upstash embeds the query server-side), gets back scored product **IDs**, and **hydrates the full product records from the catalog JSON**.

## Technology Stack

### Frontend
- **Framework**: Next.js 16 (App Router)
- **UI Library**: React 19
- **Styling**: Tailwind CSS v4 + hand-rolled UI primitives (`lucide-react`, `clsx`, `tailwind-merge`) — no external component kit
- **State Management**: Zustand
- **Chat UI**: Custom chat component consuming an NDJSON stream of live token deltas

### Backend
- **Runtime**: Node.js (Next.js Route Handlers, `runtime = "nodejs"`)
- **AI Integration**: `@anthropic-ai/sdk` pointed at the org gateway
- **Vector Database**: Upstash Vector (hosted, HTTP API, built-in embedding model)
- **Session Management**: In-memory store keyed by `sessionId`, mirrored to browser `localStorage`

### AI/ML Components
- **LLM**: **Claude Sonnet 5.5** (`ANTHROPIC_MODEL`, default `claude-sonnet-5-5`) via the **organization's Anthropic-native gateway (IBM Consulting Advantage "Coding Agent" API)** — base URL + Bearer auth token, no direct vendor key
- **Embeddings**: Upstash Vector's **built-in `openai/text-embedding-3-small`** (server-side; no separate embedding key). Local-dev fallback: in-memory cosine over **MiniLM (`@huggingface/transformers`, `Xenova/all-MiniLM-L6-v2`, 384-dim)**
- **Agent framework**: **Custom orchestrator** — a Claude-native tool-use loop. No LangChain.
- **Function calling**: Native Claude tool use, with **Zod** schemas validating every tool call

### Deployment
- **Hosting**: Vercel (frontend + Route Handlers)
- **Vector DB**: Upstash Vector (free tier)
- **Session Store**: In-memory (POC); designed to swap to Redis/Postgres for production
- **Monitoring**: Vercel logs + Upstash dashboard

## Core Components

### 1. AI Shopping Agent

**Architecture pattern:** Hybrid RAG + tool-calling.

**Capabilities:** natural-language understanding, semantic product search, context-aware recommendations, action execution (add-to-cart, navigate, checkout), search-history personalization, and marketing-product injection.

**Implementation approach — a tool-use loop (no separate intent classifier):**

```
User message
  → Claude decides which tool(s) to call (may batch several in one step)
  → Orchestrator executes tools, feeds results back
  → Loop repeats up to MAX_STEPS (6) until Claude answers in natural language
  → Products accumulated across tool calls → de-duped → one card per variant
    family before any duplicate variant → capped at 12
  → Cards re-ordered to match the order Claude names them in its reply
  → Streamed back with a structured trailer (products, action, suggestions)
```

**The eight agent tools** (Zod-validated; the executor never throws — errors return as tool results):
`search_products`, `get_product_details`, `add_to_cart`, `navigate_to_product`, `navigate_to_category`, `navigate_to_checkout`, `get_search_history`, `get_marketing_recommendations`.

**Grounding (anti-hallucination):** the system prompt forbids inventing products/prices/ids — the agent may only reference items returned by a tool in the current turn, and must resolve references ("the ribeye", "the second one") to a real id before acting.

### 2. Vector Search System

**Purpose:** semantic product discovery beyond keyword matching.

- Product records are embedded into Upstash from a composed text (`name` + category/subcategory + description + tags + use-cases). **The catalog is therefore indexed by food, not by audience** — see the occasion-vocabulary section of [catalog-distribution.md](catalog-distribution.md) for why that matters and how it's handled.
- At query time, Upstash embeds the user's query server-side and returns the top-K nearest products by cosine similarity, with **SQL-like metadata filters** (`category = 'seafood' AND subcategory = 'Desserts' AND price <= 200 AND inStock = true`).
- **Relevance floor + lexical fallback.** Both stores refuse to pass off noise as an answer. If the top hit is below the floor (`SIM_FLOOR = 0.70` on Upstash, calibrated from live scores: real matches land 0.73–0.86, off-vocabulary queries collapse to 0.65–0.70 where the ranking is noise rather than a weak signal), retrieval falls back to weighted keyword/tag overlap and marks results `method: "keyword"`. `recommendProducts` tags those `reason: "fallback"` and `search_products` attaches a `note` telling the agent to say the match is approximate. With no lexical overlap either, the store returns empty so the popular-items fallback engages.
- Results feed `recommendProducts`, which applies **personalization** (a small boost to categories the user recently browsed), **diversification**, and **marketing injection** (one featured item at slot ~4), then tags each result with a reason: `match | personalized | marketing | popular | fallback`.
- **Diversification.** The generated catalog expands each base item across grades and pack sizes, so those variants carry near-identical embedding text and one weakly-matching family could occupy every slot. Retrieval over-fetches 4×, then caps results at 2 per variant family and 4 per subcategory, relaxing in stages (subcategory cap first, family cap last) so a legitimately narrow query still fills the page. The orchestrator applies a second pass across the whole turn — one card per family before any duplicate variant — so a multi-search answer doesn't spend its card budget on pack sizes of the same item.

**Example:** "something for a romantic dinner" → Filet Mignon, Lobster Tails, Surf & Turf — by meaning, not keywords.

### 3. Product Catalog Structure

The catalog is the **record store** (JSON), while Upstash holds only vectors + light metadata. Full products are hydrated by id from the catalog after retrieval.

**Product schema (camelCase, TypeScript):**
```jsonc
{
  "id": "prod_001",
  "name": "Filet Mignon 8-Pack",
  "category": "beef",                 // category id slug
  "subcategory": "Steaks",
  "description": "…",
  "longDescription": "…",
  "price": 129.99,
  "originalPrice": 159.99,            // optional; renders as strikethrough
  "imageUrl": "https://…",
  "images": ["https://…"],
  "tags": ["premium", "tender", "romantic"],
  "useCases": ["romantic dinner", "special occasion"],
  "nutritionalInfo": { "calories": 370, "protein": 40, "fat": 22 },
  "cookingInstructions": "…",
  "inStock": true,
  "rating": 4.8,
  "reviewsCount": 1247,
  "isMarketingFeatured": false,
  "isBestseller": true,
  "isNewArrival": false,
  "servings": 8
}
```

**Catalog scale (POC):** **1,000 products** — 56 hand-curated (`prod_*`) + 944 deterministically generated (`gen_*`) — across **7 categories / 31 subcategories**, all indexed in Upstash. (See [catalog-distribution.md](catalog-distribution.md).)

### 4. Session & Personalization

- Session-based cart, last-10 search history, and recently-browsed categories.
- Personalization boosts vector hits in recently-browsed categories (e.g. browse seafood then steak → surf & turf surfaces).
- Storage is an **in-memory `SessionStore` (Map)** mirrored to `localStorage`, behind a `SessionStore` interface for a production swap to Redis/Postgres.

```typescript
interface UserSession {
  sessionId: string;
  cart: CartItem[];
  searchHistory: SearchQuery[];   // last 10
  preferences: UserPreferences;
  lastActivity: number;
}
```

## System Flow Diagrams

### User Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant ChatUI
    participant Orchestrator
    participant Claude
    participant Upstash
    participant Catalog

    User->>ChatUI: "Show me steaks for grilling"
    ChatUI->>Orchestrator: POST /api/chat (NDJSON stream)
    Orchestrator->>Claude: message + tool schemas
    Claude-->>Orchestrator: tool_use: search_products
    Orchestrator->>Upstash: query (embedded server-side) + filters
    Upstash-->>Orchestrator: scored product IDs
    Orchestrator->>Catalog: hydrate products by ID
    Orchestrator->>Orchestrator: personalize + inject marketing + tag reasons
    Orchestrator->>Claude: tool_result (compact product briefs)
    Claude-->>Orchestrator: natural-language answer
    Orchestrator->>Orchestrator: reorder cards to match reply, then cap 12
    Orchestrator-->>ChatUI: text stream + {products, action, suggestions} trailer
    ChatUI-->>User: reply + product cards in chat & grid
```

### Agent Decision Flow (tool-use loop)

```mermaid
flowchart TD
    A[User message] --> B[Claude tool-use step]
    B -->|search_products| C[recommendProducts → Upstash → hydrate]
    B -->|get_product_details| D[Fetch product by id]
    B -->|add_to_cart| E[Validate id → update session cart]
    B -->|navigate_to_*| F[Emit navigation/checkout action]
    B -->|get_search_history / get_marketing_recommendations| G[Personalization / promo pool]
    B -->|no tool → final text| H[Answer]
    C --> B
    D --> B
    E --> B
    F --> B
    G --> B
    H --> I[Accumulate products, dedup, reorder to match reply, cap 12 one-per-family first]
    I --> J[Stream reply + trailer to UI]
```

## Key Features

### Feature 1 — Intelligent Product Search
1. `search_products` tool → `recommendProducts`
2. Upstash semantic search (query embedded server-side) + metadata filters
3. Personalization boost + marketing injection
4. Return up to ~10 ranked products **per search** (`limit` default 9 + the injected marketing item; schema caps `limit` at 12), each tagged with a reason. Distinct from the **per-turn** card cap of 12, which applies after products from every search in the turn are merged.

### Feature 2 — Contextual Add-to-Cart
The agent resolves references ("the ribeye", "the middle one", "the second option") to a concrete product id from the most recent results, adds it, and confirms in natural language.

### Feature 3 — Smart Navigation
Product cards, category links, and checkout initiation emit a structured `action` (navigate/checkout) that the frontend routes to stub pages.

### Feature 4 — Search-History Personalization
Every search is recorded; recently-browsed categories give a small ranking boost to relevant results and drive cross-sell suggestions (seafood → steak → surf & turf). Personalized cards carry a "Picked for you" badge.

### Feature 5 — Marketing Product Integration
One relevant marketing-featured product is injected at ~slot 4 of the results (kept out of the curated 5–10 marketing invariant). The agent may mention it naturally ("you might also like…") but is instructed never to oversell.

```typescript
// recommend.ts (simplified)
const MARKETING_SLOT = 3;                 // injected at index 3 (the 4th card)
const PERSONALIZATION_BOOST = 0.05;       // added to score for recently-browsed categories
```

## Data Model

**Categories (7):** Beef, Pork, Seafood, Poultry, Sides & Appetizers, Gift Packages, Seasonal Specials — 31 subcategories total (30 distinct names; `Combos` appears under both Beef and Seafood).

**Embedding text** (composed per product, embedded by Upstash):
```typescript
const text = [
  product.name,
  `${categoryName} ${product.subcategory}`,
  product.description,
  product.tags.join(" "),
  product.useCases.join(" "),
].join("\n");
```

## API Design

All routes are Next.js Route Handlers under `/api`:

```
POST /api/chat                 # agent turn — streams NDJSON:
                               #   {type:"start", sessionId}
                               #   {type:"text", delta, reset?} …   (live token deltas)
                               #   {type:"meta", products, reasons, action, suggestions, toolCalls, cart}
                               #   {type:"done"} | {type:"error", message}
GET  /api/session?sessionId=   # get/create a session
POST /api/session              # create a session
GET  /api/cart?sessionId=      # read cart
POST /api/cart                 # add/remove item
GET  /api/products/search?q=&category=&limit=
GET  /api/products/[id]        # product details
```

**The `reset` flag on `text` events.** Claude sometimes emits a short "let me look
that up" preamble before calling a tool, and only the *last* text-emitting step is
the real answer. The orchestrator marks the first delta of a later text segment
`reset: true`, telling the client to clear what it has shown and stream the final
answer into a clean bubble; the flag is omitted (falsy) for normal appends.

## Agent Function Definitions (actual schemas)

```typescript
// Validated with Zod, converted to Claude tool schemas. Representative params:
search_products      { query: string, category?: enum, subcategory?: string, minPrice?: number, maxPrice?: number, limit?: number(≤12, default 9) }
get_product_details  { productId: string }
add_to_cart          { productId: string, quantity?: number }
navigate_to_product  { productId: string }
navigate_to_category { categoryId: enum }
navigate_to_checkout { }
get_search_history   { }                 // uses the session from server context
get_marketing_recommendations { context?: string }
```
Category enum: `beef | pork | seafood | poultry | sides | gifts | seasonal`.

## UI/UX Design

### Chat Interface
```
┌─────────────────────────────────────────┐
│  Omaha Steaks Shopping Assistant        │
├─────────────────────────────────────────┤
│  [User Message]                         │
│  [Agent Response]                       │
│  ┌───────┐ ┌───────┐ ┌───────┐         │
│  │Product│ │Product│ │Product│  … (≤12)│
│  └───────┘ └───────┘ └───────┘         │
├─────────────────────────────────────────┤
│  Type your message…              [Send] │
└─────────────────────────────────────────┘
```
Product cards embedded in chat + a grid; per-card badges ("Picked for you" / Featured / Bestseller / New); quick actions (Add to Cart, View); suggested follow-up chips; cart sidebar.

### Product Card
```
┌─────────────────────┐
│   [Product Image]   │
│ Product Name        │
│ ★★★★☆ (4.5) 234     │
│ $XX.XX  ($was)      │
│ [Add to Cart] [View]│
└─────────────────────┘
```

## Provider Abstraction & Production Scaling

The core pattern (RAG + tool-calling) scales to any catalog size because the LLM only ever sees the top-K retrieved products, never the whole catalog. The three POC-grade pieces are isolated behind interfaces so the production swap is a **single-file change**:

| POC implementation | Interface | Production swap |
|---|---|---|
| Upstash Vector (free tier) + built-in embeddings | `VectorStore` / `EmbeddingProvider` | Managed ANN (Upstash paid / Pinecone / pgvector) + hosted embedding + reranker |
| Catalog JSON as record store | `getProductById` seam | Real product DB (Postgres) / live Omaha Steaks product API |
| In-memory session (Map) + localStorage | `SessionStore` | Redis / Postgres |
| Org gateway (`@anthropic-ai/sdk`) | `getAnthropic()` factory | Direct Anthropic / Bedrock / Vertex — same code |

The `VectorStore` interface also leaves room for **hybrid search** (semantic + lexical/BM25 + filters) and a **reranker** — the standard pattern for fast, correct retrieval over a large production catalog.

## Deployment

**Vercel** (framework: Next.js). Environment variables:
```
ANTHROPIC_BASE_URL           # org gateway root (SDK appends /v1/messages)
ANTHROPIC_AUTH_TOKEN         # gateway Bearer token (Coding Agent key)
ANTHROPIC_MODEL              # claude-sonnet-5-5
UPSTASH_VECTOR_REST_URL
UPSTASH_VECTOR_REST_TOKEN
NEXT_PUBLIC_APP_URL          # for navigation links
```
> Retrieval was moved to Upstash specifically so the serverless function stays within Vercel's 250 MB limit (the local embedding model's native libraries exceeded it). No `OPENAI_API_KEY`, `PINECONE_API_KEY`, or Redis are used.

### Performance

Two of the three planned latency optimizations have shipped. Full measurements and
method in [latency-optimization.md](latency-optimization.md).

**Shipped:**

- **Real token streaming.** Each loop step calls `anthropic.messages.stream(...)` and forwards `text` deltas live through `runAgent`'s `onTextDelta` callback to the NDJSON `text` events; `await stream.finalMessage()` still yields the assembled message for the unchanged tool-handling logic. The earlier "fake stream" (await the whole turn, then replay the finished text in 16-char chunks behind a `sleep(10)`) is gone, along with ~100–200 ms/turn of pure overhead. On a reply with no tool calls the first token now arrives in ~1 s. On a turn that searches, the first token is still gated by the tool-decision round-trip, the search and the answer round-trip, so it lands at a median of ~6–7 s, and the whole answer then arrives within ~0.3 s — streaming saves little on those turns. (The original July 2026 measurement of ~1.6–1.8 s did not reproduce; the model it ran on was not recorded, and the then-default was `claude-sonnet-4-6`. See [Measured latency](#measured-latency-2026-12-01).)
- **Parallel tool execution.** A step's batched tool calls run under `Promise.all(...)`, then fold back in original order so product accumulation stays deterministic (de-dup by id, first reason wins). Two `search_products` in one step now cost ~1× the ~450 ms Upstash latency instead of ~2×, which is what makes the multi-course "one search per course" prompting strategy affordable.

**Still open:**

- **Prompt caching (`cache_control`)** — gateway behaviour is now known: every response reports `cache_read_input_tokens` ≈ 2,800 (the system prompt + 8 tool schemas) even though the app sends no `cache_control`, so that prefix is already cached upstream. Explicit `cache_control` is therefore unlikely to move latency; what remains is output tokens (the model writing out several tool calls) and the second round-trip. Not implemented, and probably not worth it.
- **Tool-decision round-trip before the answer.** Streaming only helps when the answer itself takes a while to generate. On a turn that searches, the user sees bare typing dots for ~5–9 s before the first token. A "Searching…" status event during tool steps would fill that gap and is the cheapest perceived-latency fix — **not implemented**.

**Baseline figures:** Upstash query ≈ 400–500 ms (July 2026 benchmark; not re-measured since). A turn with no tools is 1 gateway round-trip; a turn that searches is 2 (11 traced turns; longer chains are possible but were not seen).

#### Measured latency (2026-12-01)

Local `next start` → org gateway → live Upstash index, model `claude-sonnet-5-5`; 10 distinct prompts per case in interleaved order, 3 warm-ups discarded. Request to first streamed `text` event, and to the end of the turn:

| Turn type | First token, median (min–max) | Whole turn, median |
|---|---|---|
| No tools called | 0.98 s (0.38–1.78) | 2.16 s |
| Search (2–6 `search_products` calls) | 6.92 s (4.66–9.31) | 7.22 s |
| Multi-course (3–4 searches) | 6.59 s (5.85–9.68) | 6.82 s |

- A bare gateway call that decides which tools to call (real system prompt + 8 schemas) took a median 2.75 s (1.59–4.26 s, n=10), with its first stream event at ~1.1 s. A tool turn needs a second round-trip after the search results, so the gateway accounts for a large share of the ~6.6–6.9 s; the remainder is not attributed.
- First-token latency crept up over the run (≈4.7 s → ≈9.3 s on search turns): consistent with rising gateway load, but not provable from 10 points.
- **Do not benchmark with a repeated prompt.** Re-sending one identical prompt gave a 2.6 s median (n=6) against 6.9 s for distinct prompts; something upstream appears to cache repeated requests.
- Not measured: a deployed Vercel instance (same model, different network path), the earlier `claude-sonnet-4-6`, or concurrent load. Method and detail in [latency-optimization.md](latency-optimization.md).

## Demo Scenarios

1. **Discovery** — "I'm planning a BBQ for 10 people this weekend" → relevant packs + a marketing item as cards.
2. **Personalization** — "Show me steaks" after seafood searches → surf & turf surfaces with a "Picked for you" badge.
3. **Navigation & checkout** — "Take me to the ribeye page" / "I'm ready to check out" → navigation actions fire.

## Success Metrics (POC)

- **Technical:** search latency in the low seconds; grounded answers (no fabricated products — enforced by prompt + validation); tool-call success (executor never throws); clean demo runs.
- **Business:** conversational quality, recommendation relevance, ease of cart operations, marketing visibility.

## Risk Mitigation

1. **LLM hallucination** → strict grounding rules + product-id validation; empty results fall back to popular items.
2. **Latency** → real token streaming + parallel execution of batched tool calls, both shipped. Measured first token is ~1 s with no tools but ~6–7 s when the agent searches first (two sequential gateway round-trips). The gateway already caches the prompt prefix; a "Searching…" status event is still open. See [Measured latency](#measured-latency-2026-12-01).
3. **Poor matches** → semantic search with a similarity threshold and keyword fallback; popular-items fallback.
4. **Gateway rate limits** → the shared org key enforces per-minute token limits; production should use a dedicated/raised-limit key. The SDK retries transient errors.
5. **Serverless size limits** → retrieval offloaded to Upstash (lesson learned during deploy).

## Cost (POC, monthly)

- **LLM**: via the organization's gateway — no direct per-token vendor bill to this project (subject to the org's shared quota).
- **Upstash Vector**: $0 (free tier; 1,000 vectors is well within limits).
- **Vercel**: $0 (Hobby) or $20 (Pro).

*Production costs will depend on the chosen managed vector DB tier, hosted embedding/reranker usage, a session store, and gateway/token volume.*

## Next Steps After Approval

1. **Integration** — connect the live Omaha Steaks product API + real cart/checkout + auth.
2. **Retrieval hardening** — managed ANN tier, hosted embeddings, hybrid search + reranker for large-catalog precision.
3. **Infrastructure** — durable session store (Redis/Postgres), monitoring/logging, rate limiting, CI/CD.
4. **Enhancements** — richer conversation memory, image-based search, recipe suggestions, analytics/A-B testing on ranking and marketing injection.

## Conclusion

The implemented POC demonstrates a production-shaped architecture: a grounded, tool-calling agent over hosted semantic retrieval, proven at a 1,000-product scale, with every POC-grade component isolated behind an interface for a clean, low-risk path to production.
