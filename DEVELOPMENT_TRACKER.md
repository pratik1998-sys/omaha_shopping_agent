# Omaha Steaks Shopping Agent — Development Tracker

A living record of POC build progress so work can resume across sessions.
Plan of record: `C:\Users\PratikKumarSingh\.claude\plans\i-am-going-to-synchronous-coral.md` *(a file on the original author's machine — not in this repo)*

Specs: [`docs/`](docs/)
- [`architecture_design.md`](docs/architecture_design.md) — engineering source of truth, **as built**
- [`agent-orchestrator-flow.md`](docs/agent-orchestrator-flow.md) — one agent turn, step by step
- [`catalog-distribution.md`](docs/catalog-distribution.md) — catalog counts + occasion vocabulary
- [`latency-optimization.md`](docs/latency-optimization.md) — streaming/parallel-tools work + latency measurements
- [`architecture_client.md`](docs/architecture_client.md) — stakeholder summary · [`omaha_usecase.md`](docs/omaha_usecase.md) — the client brief
- [`implementation_roadmap.md`](docs/implementation_roadmap.md) — the **original pre-build plan** (historical: it names OpenAI/Pinecone/Redis, which the project does not use)

## Status legend
⬜ todo  ·  🟡 in progress  ·  ✅ done  ·  ⏸️ blocked

## Current status
**✅ POC complete and live.** Phases 0-9 shipped. Deployed on Vercel; **Claude Sonnet 5.5** (`claude-sonnet-5-5`, confirmed in the Vercel environment variables on 2026-12-01) through the org Anthropic-native gateway; retrieval on **Upstash Vector** over a **1,000-product catalog**; real token streaming and parallel tool execution. Nothing blocking is recorded — open items are under [Known gaps](#known-gaps--backlog).

### Last verified — 2026-12-01 (local machine, `claude-sonnet-5-5`)
- `npm run typecheck`, `npm run validate` (1,000 products, 8 marketing-featured) and `npm run test:order` (7 checks) pass; `npm run build` succeeds (10 routes).
- Gateway ping OK. A `next start` run of 36 chat turns against the live Upstash index had no errors and no keyword-fallback warnings.
- Latency: first token ≈ **1 s** when no tool is called, ≈ **6–7 s** when the agent searches first (two gateway round-trips). Detail in [`docs/latency-optimization.md`](docs/latency-optimization.md#re-measurement-2026-12-01).
- **Not run in that session:** `test:agent`, `test:e2e`, `test:search`, `verify:index`, and any check against the deployed site.

## Phase mapping (tracker ↔ roadmap)

This tracker (build-execution view, Phase 0-8) and `docs/implementation_roadmap.md`
(team-distribution view, Phase 1-7) cover the same work with different numbering.
The tracker is ordered by **build dependency** (data → core libs → agent → API);
the roadmap is ordered for **team hand-off** (API before agent). Same deliverables.
Phases 8b, 8c and 9 happened after the roadmap and have no roadmap equivalent.

| Tracker phase (this doc) | Roadmap phase · tasks | Work area |
|---|---|---|
| **0** Scaffolding & tracker | Phase 1 · Day 1 (Tasks 1.1-1.3) | Project init, deps, env, structure |
| **1** Data layer | Phase 1 · Day 2 (Task 2.1) + Phase 2 (Tasks 2.1-2.2) | Domain types + mock catalog/categories |
| **2** Core libs | Phase 2 (Tasks 2.3-2.4) + Phase 3 (Task 3.1) | Seed/embeddings, vector store, catalog accessors, session store |
| **3** Agent | Phase 4 (Tasks 4.1-4.3) | Tools, system prompt, orchestrator |
| **4** API routes | Phase 3 (Tasks 3.2-3.4) + Phase 4 (Task 4.4) | session/products/cart/chat routes + wire `/api/chat` |
| **5** Frontend | Phase 5 (Tasks 5.1-5.5) | Chat UI, product cards, cart, navigation, stub pages |
| **6** Personalization & marketing | Phase 6 (Tasks 6.1-6.3) | History tracking, preference ranking, marketing injection |
| **7** Testing & refinement | Phase 7 · Day 18 (Tasks 18.1-18.2) | 5 e2e scenarios, error handling, perf |
| **8** Deploy & demo prep | Phase 7 · Days 16-17 (Tasks 16.x-17.x) | Vercel deploy, demo script, presentation |
| **8b / 8c** Hosted vector DB · catalog scale-up | — | Upstash Vector, 1,000-product catalog |
| **9** Post-launch quality & performance | — | Card ordering, streaming, retrieval quality, docs |

> Ordering note: the tracker builds the **session store** inside Phase 2 (core libs)
> and the **agent** (Phase 3) before the **API routes** (Phase 4); the roadmap lists
> API (Phase 3) before agent (Phase 4). Both arrive at identical deliverables.

## Phases

> Checklists below are the record of what was built **when**. Where a line has since
> been superseded, it carries a *now:* note rather than being rewritten.

### Phase 0 — Scaffolding & tracker ✅
- [x] `create-next-app` (TS, Tailwind, App Router, `src/`, ESLint)
- [x] Install deps: `@anthropic-ai/sdk`, `@huggingface/transformers`, `zustand`, `zod`, `lucide-react`, `clsx`, `tailwind-merge`, `nanoid`, `tsx` (dev); `@upstash/vector` added in Phase 8b
- [x] `next.config.ts` → `serverExternalPackages: ['@huggingface/transformers']`
- [x] Folder skeleton (`api/`, `components/`, `lib/`, `scripts/`, `data/`)
- [x] `.env.example` + `.env.local`, `npm run seed` / `typecheck` scripts — *now:* `.env.example` was git-ignored by `.env*` and never committed; un-ignored 2026-12-01 (`!.env.example`)
- [x] `DEVELOPMENT_TRACKER.md`
- [x] Verify the app boots clean — never ticked at the time; covered by the Phase 4 dev-server curl run and the Phase 5 browser click-through, and `npm run build` + `npm start` re-confirmed on 2026-12-01

### Phase 1 — Data layer ✅
- [x] `src/lib/types/index.ts` (Product, Category, CartItem, UserSession, SearchQuery, UserPreferences, NutritionalInfo, AgentMessage, AgentAction) — added `useCases` on Product for embedding text
- [x] `src/data/products.json` — **56 products**, all 7 categories, tags + useCases + ratings, **8 marketing-featured**, 9 bestsellers, 3 new arrivals (*now:* these are the 56 *curated* products; the full catalog is 1,000 — see 8c)
- [x] `src/data/categories.json` — 7 categories with subcategories
- [x] Placeholder imagery via `placehold.co` URLs (no binaries committed; hosts allowlisted in `next.config`)
- [x] Verify: `npm run validate` + `npm run typecheck` pass — 50+ products, required fields, category/subcategory referential integrity, 5-10 marketing

### Phase 2 — Core libs ✅ (built behind provider interfaces)
- [x] `src/lib/db/embeddings.ts` — `EmbeddingProvider` interface + `LocalMiniLMProvider` (warm singleton) — *now:* local-dev fallback only
- [x] `src/lib/db/data.ts` — cached JSON loaders; embeddings.json missing → graceful null
- [x] `src/lib/db/vector.ts` — `VectorStore` interface + `InMemoryVectorStore` (cosine top-K, filters, keyword fallback below 0.25 threshold) — *now:* used only when `UPSTASH_VECTOR_REST_URL` is unset; the shared contracts and keyword search live in `vector-shared.ts`
- [x] `src/scripts/seed-embeddings.ts` → `src/data/embeddings.json` (56 × 384-dim, committed) — *now:* 1,000 × 384-dim, ~8 MB, excluded from the serverless bundle
- [x] `src/lib/db/products.ts` (getById/byIds/byCategory, getMarketingPool, getPopular, productEmbeddingText) — *now:* also `productFamily`
- [x] `src/lib/db/session.ts` — `SessionStore` interface + in-memory impl (cart, last-10 history, recent-categories derivation, preferences)
- [x] Verify: `npm run typecheck` clean; `npm run seed` wrote vectors; `npm run test:search` — 6/6 checks pass incl. "romantic dinner" → filet/surf&turf and a category-filter override

### Phase 3 — Agent ✅
- [x] `src/lib/agent/llm.ts` — gateway client factory (`getAnthropic()`/`getModel()`, lazy singleton, Bearer auth, extra-headers); `test-llm.ts` + `npm run test:llm` — gateway verified
- [x] `src/lib/agent/recommend.ts` — search + history-personalization boost + marketing injection (reused by API in Phase 4)
- [x] `src/lib/agent/tools.ts` — 8 tools, Zod-validated, wired to Phase 2; `executeTool` never throws (errors → tool_result)
- [x] `src/lib/agent/prompts.ts` — grounded system prompt (never invent products, marketing/personalization, cart-aware)
- [x] `src/lib/agent/orchestrator.ts` — Claude tool-use loop (Sonnet 4.6 when built; Sonnet 5.5 now) → `{ responseText, products, action, suggestions, toolCalls }`
- [x] Verify: `npm run typecheck` clean; `npm run test:agent` — all e2e checks pass (BBQ discovery+marketing, add-to-cart, seafood→steak personalization, navigate, checkout, grounding/no-fabrication)

### Phase 4 — API routes ✅
- [x] `src/lib/api/cart.ts` — shared `cartSnapshot` (items/count/total)
- [x] `/api/session` (POST create, GET fetch/rebind) · `/api/products/search` (reuses `recommendProducts`) · `/api/products/[id]` · `/api/cart` (GET, POST add/remove)
- [x] `/api/chat` — NDJSON stream: `start` → `text` chunks → `meta` (products/action/suggestions/cart) → `done`; graceful `error` event
- [x] Orchestrator fix: products now accumulate + dedupe across tool calls (search-first, cap 8) so UI cards match the reply — *now:* card cap is 12 (8 → 10 in Phase 9, 07-13; → 12 on 08-31)
- [x] Verify: dev server + curl all routes — session/cart/search/details/404s OK; chat streams 32 chunks + correct meta; cart persists across calls; `npm run typecheck` clean (Node runtime, `force-dynamic`)

### Phase 5 — Frontend ✅
- [x] `src/lib/utils.ts` (cn, formatPrice) + UI primitives `Button`, `Badge`
- [x] `src/lib/store/useStore.ts` — Zustand: session init, NDJSON `/api/chat` stream consumer, cart ops, nav, `localStorage` mirror of the **session id only** (the cart lives server-side and is *not* mirrored)
- [x] Chat: `ChatInterface` (header+cart button, nav effect), `MessageList` (markdown-lite + typing dots + clickable suggestions), `MessageInput`, `ProductCard`
- [x] Cart: `CartSidebar` (slide-over drawer), `CartItem`; `AddToCartButton` for product pages
- [x] Stub pages: `product/[id]` (details + add to cart), `category/[id]` (grid), `checkout` (cart + place-order demo); `page.tsx`/`layout.tsx`
- [x] Tightened system prompt: cards render products → agent keeps text short
- [x] Verify: `npm run typecheck` + `npm run build` clean (10 routes); dev SSR smoke — `/`, `/product/[id]`, `/category/[id]`, `/checkout` → 200, bad product → 404
- [x] Manual: browser click-through verified (2026-06-25) — streaming chat, product cards, add-to-cart drawer, agent-driven navigation (checkout/product/category), images all working as expected

### Phase 6 — Personalization & marketing ✅
- [x] Engine already in place (Phase 3): search-history recorded on every search, category boosting + marketing injection in `recommend.ts`, NL personalization/marketing in the agent
- [x] **Surfaced `reason` to the UI** — threaded id→reason from `recommend` → tools (`productReasons`) → orchestrator → `/api/chat` meta → store → `ProductCard`
- [x] `ProductCard` badges: "Picked for you" (personalized, indigo) + existing "Featured" (marketing/featured); new `personalized` Badge tone
- [x] Verify: `npm run typecheck` + `npm run build` clean; `npm run test:agent` — all e2e scenarios pass plus new **S5** deterministic engine check (seafood history → re-search seafood = 5 personalized + 1 marketing injected + 1 match)

### Phase 7 — Testing & refinement ✅
- [x] `test-e2e.ts` (`npm run test:e2e`) — edge/resilience: empty-result→popular fallback, invalid product ref→graceful tool error, unknown tool→graceful error, marketing visibility; + latency timing
- [x] Hardening: `llm.ts` 60s request timeout (hung gateway → graceful error event, not infinite spinner); confirmed `MessageInput` locks send while streaming
- [x] API error paths verified via curl: chat (no/empty/invalid body)→400, search (no q / bad category)→400, cart (no sid)→400 / (bad product)→404, product not found→404, valid→200
- [x] Latency measured: full agent turns ~2.5-6.4s (gateway round-trips); local vector search sub-ms; streamed UI keeps perceived latency low — documented honestly (doc's <2s = the search step) — *now:* see the 2026-12-01 re-measurement in `docs/latency-optimization.md`
- [x] Verify: `npm run test:agent` (5 scenarios) + `npm run test:e2e` (edge+latency) pass; `npm run typecheck` + `npm run build` clean

### Phase 8 — Deploy & demo prep ✅
- [x] `README.md` (setup/env/scripts/layout/deploy + post-deploy checklist + known limits) — *now:* rewritten 2026-12-01 to match the Upstash-backed system
- [x] `docs/demo_script.md` (5 scenarios + presenter warm-up + safety notes) — *now:* removed in `785a6a1` (docs refactor); there is no demo script in the repo
- [x] **Embeddings-on-Vercel decision: semantic with graceful keyword fallback.** `vector.ts` falls back to keyword search if query embedding fails in the serverless runtime; Transformers cache → `/tmp` on Vercel (`embeddings.ts`); `/api/chat` `maxDuration = 60` — *now:* superseded by 8b; on Vercel the local model never loads
- [x] Verify: `npm run typecheck` + `npm run build` clean (10 routes)
- [x] **Deployed to Vercel** + env vars set (`ANTHROPIC_*` + `UPSTASH_VECTOR_*`); retrieval on Upstash so the function is under the size limit
- [x] **Production verified end-to-end** (2026-07-09) — chat/cards/cart/navigation working; Upstash query count rising confirms live hosted search

### Phase 8b — Hosted vector DB ✅ (2026-07-09)
- [x] `vector-upstash.ts` (`UpstashVectorStore`: query-by-text + metadata filters), selected in `vector.ts` when `UPSTASH_VECTOR_REST_URL` is set
- [x] `migrate-upstash.ts` (`npm run migrate:upstash`); index created with Upstash's built-in embedding model (recorded at the time as `openai/text-embedding-3-small`, dense, cosine)
- [x] Verify: `test:search` passes via Upstash (scores ~0.72-0.86); dev-server search confirmed hosted retrieval

### Phase 8c — Catalog scale-up ✅ (2026-07-09)
- [x] `generate-catalog.ts` (deterministic, seeded) → `products.generated.json`; `data.ts` concatenates curated + generated → **1,000 products** (56 `prod_*` + 944 `gen_*`)
- [x] `validate` checks the combined catalog; all 1,000 upserted to Upstash; new `bench-search.ts`
- [x] Verify: relevance holds among 1,000 distractors; search latency avg ~480 ms / p50 ~430 ms; shipped to Vercel the same day

### Phase 9 — Post-launch quality & performance ✅
- [x] **2026-07-13 — card ordering** (`7f27691`): `order.ts` / `orderProductsByMention` re-orders the cards to follow the order the reply names products; `npm run test:order`; card cap 8 → 10
- [x] **2026-07-14 — generated-name fix** (`5adbf60`): fix for generated products with doubled names (generator + regenerated catalog)
- [x] **2026-07-17 — streaming + parallel tools** (`5df8563`): real token streaming (`messages.stream`), `reset` flag on `text` events, `Promise.all` over a step's tool calls, fake typing delay removed — see `docs/latency-optimization.md`
- [x] **2026-08-31 — occasion/audience queries** (`3267721`): prompt translates occasions into food terms and fans out one search per course; catalog `ItemProfile` vocabulary (kids/teen/party terms); `SIM_FLOOR = 0.70` on Upstash with keyword fallback; per-search diversification (4× overfetch, ≤2 per variant family, ≤4 per subcategory); per-turn `capByFamily` and card cap 12; `vector-shared.ts`; `npm run verify:index`; `embeddings.json` excluded from the serverless bundle
- [x] **Docs:** architecture doc rewritten "as built" (07-16); `demo_script.md` removed (08-27); docs synced and catalog figures re-verified (09-16)
- [x] **2026-12-01 — audit + sync:** README rewritten; `.env.example` un-ignored; default model → `claude-sonnet-5-5`; latency re-measured and the docs' stale first-token figure corrected; this tracker brought up to date

## Known gaps / backlog

Open items, roughly by value. None blocks the demo.

**Product / UX**
- [ ] **"Searching…" status event.** On turns that search, the chat shows only typing dots for ~5-9 s before the first token. Cheapest perceived-latency fix; the NDJSON protocol needs a new event type handled in `useStore.ts`.
- [ ] **Latency of the tool-decision round-trip.** The model writes out up to 6 `search_products` calls in one step. Capping parallel searches, or a lighter model for the decision step, would shorten it — changes agent behaviour, so needs a product decision.
- [ ] **No clickable category / checkout entry point in the chat UI.** Category navigation only happens when the agent chooses it; the cart drawer has a checkout button. The use-case brief says "when clicked".
- [ ] **Off-category promos.** No pork or poultry item is marketing-featured, so an *unfiltered* pork/poultry search gets an off-category promo; category-filtered searches get none.
- [ ] **Steak and roast items have no `ItemProfile`**, so they remain the blandest records in the index (see `docs/catalog-distribution.md`).

**Production readiness**
- [ ] **`/api/chat` has no auth, rate limiting or message-length cap**, and every call spends gateway tokens (Next 16 renames `middleware.ts` to `proxy.ts`).
- [ ] **Durable cart and sessions.** In-memory per instance — lost on cold start or a different serverless instance — and never evicted. The browser stores only the session id.
- [ ] **No CI.** There is no `.github/`; `typecheck`, `validate` and `test:order` are offline and could run on every push. The live-gateway tests (`test:agent`, `test:e2e`) are manual.
- [ ] **`package.json` has no `engines` field** (Next 16 needs Node ≥ 20.9; the scripts use `process.loadEnvFile`).
- [ ] Real product data, images, cart and checkout (all demo/placeholder today).

**Housekeeping**
- [ ] Stale comments: `src/app/api/chat/route.ts` (top-of-file) still describes the removed fake stream; `src/lib/db/session.ts` says the client keeps a localStorage cart mirror.
- [ ] `docs/implementation_roadmap.md` — add a "historical plan" banner or prune it.
- [ ] `docs/architecture_client.md` says search responses are "sub-second"; true of the search step, but a whole turn takes seconds.
- [ ] Optional guard against doc drift: a small script asserting the headline numbers (1,000 products, 8 tools, 12 cards, `SIM_FLOOR` 0.70).

**Unverified / to confirm**
- [ ] **Live Upstash index vs. the catalog on disk.** `npm run verify:index` was not run after the 08-31 catalog change; confirm `migrate:upstash` was re-run, otherwise production retrieval scores against the old text.
- [ ] **Latency on the deployed Vercel site** and under concurrent load (only local was measured).
- [ ] Upstash query latency (~450 ms) is the July figure; not re-measured.

**Decided against / not needed**
- Explicit prompt caching (`cache_control`): the gateway already serves the ~2.8k-token prompt + tool-schema prefix from cache (every response reported `cache_read_input_tokens` ≈ 2,803) without the app sending anything.

## Decisions log
| Decision | Choice |
|---|---|
| LLM | **Claude Sonnet 5.5** (`claude-sonnet-5-5`) via `@anthropic-ai/sdk` through an **org Anthropic-native gateway** — `baseURL` (`ANTHROPIC_BASE_URL`) + Bearer `authToken` (`ANTHROPIC_AUTH_TOKEN`); model via `ANTHROPIC_MODEL`, default in `llm.ts`. Built on Sonnet 4.6; the date of the switch was not recorded. Client factory: `src/lib/agent/llm.ts` (swap-one-file for direct API/Bedrock). No `sk-ant` key. |
| Agent loop | Custom Claude-native tool-use loop (no LangChain): `MAX_STEPS = 6`, `MAX_TOKENS = 800` per reply, 8 Zod-validated tools, `executeTool` never throws. Grounding enforced by system prompt + product-id validation in tools. |
| Embeddings / vector store | **Upstash Vector** with its built-in embedding model (embeds the query server-side), via `UpstashVectorStore`. Local MiniLM + in-memory cosine remain as the zero-setup dev fallback when `UPSTASH_VECTOR_REST_URL` is unset. Originally local-only; moved to Upstash in 8b because the local model's native libraries exceed Vercel's 250 MB function limit. |
| Catalog | JSON record store (56 curated + 944 deterministically generated = 1,000, 7 categories / 31 subcategories); Upstash holds vectors + light metadata only. **Any catalog edit requires `npm run migrate:upstash`** (verify with `verify:index`) or retrieval silently scores the old text. |
| Retrieval quality | `SIM_FLOOR = 0.70` (calibrated on live scores: real matches 0.73-0.86, off-vocabulary queries collapse to 0.65-0.70) → keyword fallback + `reason: "fallback"`; 4× overfetch then ≤2 per variant family and ≤4 per subcategory, relaxed in stages; per-turn `capByFamily` and a **12-card cap**. |
| Session/cart | In-memory `SessionStore` keyed by `sessionId`; the browser keeps only the **session id** in `localStorage` — the cart is **not** mirrored client-side. Interface allows a Redis/Postgres swap. |
| Streaming | `messages.stream` per step; text deltas forwarded live as NDJSON `text` events; `reset: true` marks a final answer superseding a pre-tool preamble; a step's tool calls run under `Promise.all` and fold back in original order. |
| Benchmarking | Use **distinct prompts** per run — repeating one prompt looked ~2× faster than reality (apparent upstream caching). |
| Hosting | Vercel |
| Build cadence | Phase-gated; pause for review at each milestone |
| **Framework versions** | **Next.js 16.2.9 / React 19.2.4** (latest stable) instead of the doc's 14/18 — same App Router patterns; chosen for a fresh greenfield. |
| **Provider abstraction (scalability)** | Retrieval, sessions and the LLM client sit behind `EmbeddingProvider` / `VectorStore`, `SessionStore` and `getAnthropic()`; production swaps to a managed ANN DB + hosted embeddings + reranker, Redis/Postgres, or direct Anthropic/Bedrock — each a single-file change. RAG + tool-calling scales because the LLM only sees top-K. |

## Env vars required
- `ANTHROPIC_BASE_URL` (gateway root; SDK calls `${baseURL}/v1/messages`) · `ANTHROPIC_AUTH_TOKEN` (Bearer; secret) · `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`) · `ANTHROPIC_EXTRA_HEADERS` (optional JSON)
- `UPSTASH_VECTOR_REST_URL` · `UPSTASH_VECTOR_REST_TOKEN` — **required on Vercel**; unset locally to use the MiniLM fallback
- `NEXT_PUBLIC_APP_URL` (navigation links) · `NEXT_PUBLIC_TRACE` (`1` = print data-flow traces)
- ⚠️ Do **not** set `ANTHROPIC_API_KEY` in gateway mode (API rejects key + token together). A shell-level `ANTHROPIC_*` variable overrides `.env.local`.

## How to run / verify
Full command table (offline vs. needs-Upstash vs. spends-gateway-tokens) is in [`README.md`](README.md#scripts). Quick reference:
- `npm run dev` · `npm run build` · `npm run typecheck`
- Offline checks: `npm run validate` · `npm run test:order`
- Live: `npm run test:llm` (1-token gateway ping) · `npm run test:agent` · `npm run test:e2e` (these spend tokens on a shared, rate-limited key)
- After **any** catalog change: `npm run generate:catalog` (if the generator changed) → `validate` → `migrate:upstash` → `verify:index`

## Changelog
- **2026-06-16** — Phase 0: scaffolded Next.js 16/React 19 project, installed deps, configured `next.config`, folder skeleton, env files, seed/typecheck scripts, created this tracker.
- **2026-06-16** — Phase 1: domain types (`src/lib/types/index.ts`), 56-product catalog + 7 categories (`src/data/*.json`), `validate-catalog.ts` + `npm run validate`. Verified: typecheck clean, validation passes (56 products, 8 marketing).
- **2026-06-16** — Phase 2: retrieval core behind `EmbeddingProvider`/`VectorStore`/`SessionStore` interfaces (`src/lib/db/*`), seed script wrote `embeddings.json` (56×384-dim, ~13s), `test-search.ts` + `npm run test:search`. Verified: typecheck clean, 6/6 semantic-search checks pass (incl. romantic-dinner example + category-filter override).
- **2026-06-16** — Phase 3 (LLM integration): `src/lib/agent/llm.ts` gateway client factory (Anthropic-native gateway, Bearer auth), `.env` switched to `ANTHROPIC_BASE_URL`/`ANTHROPIC_AUTH_TOKEN`, `test-llm.ts` + `npm run test:llm`. Verified: live gateway call OK (served `claude-sonnet-4-6`, "pong").
- **2026-06-19** — Phase 3 (agent): `recommend.ts`, `tools.ts` (8 tools), `prompts.ts`, `orchestrator.ts` + `test-agent.ts`/`npm run test:agent`. Verified end-to-end on the live gateway: discovery+marketing, add-to-cart, seafood→steak personalization, product navigation, checkout, and grounded refusal (no fabrication).
- **2026-06-24** — Phase 3 Agent Gateway debug: gateway is **LiteLLM**; the working `ANTHROPIC_BASE_URL` had **no `/v1`** (the SDK appends `/v1/messages`; a trailing `/v1` caused doubled-path 404s). `llm.ts` now normalizes the base URL (strips trailing `/v1`+slash) and `test-llm.ts` warns when OS env vars override `.env.local` (Node's env-file loader does not override existing shell vars). Fixed `.env.local` base + replaced an invalid token with the valid gateway key.
- **2026-06-24** — Phase 4 (API routes): `src/lib/api/cart.ts` + `/api/{session,products/search,products/[id],cart,chat}`. `/api/chat` streams NDJSON via `runAgent`. Orchestrator now accumulates+dedupes products (search-first, cap 8). Verified by curling every route against the dev server (incl. streamed chat + cart persistence); typecheck clean.
- **2026-06-24** — Phase 5 (frontend): Zustand store (NDJSON stream consumer + cart + nav), chat UI (`ChatInterface`/`MessageList`/`MessageInput`/`ProductCard`), cart drawer (`CartSidebar`/`CartItem`), stub pages (`product/[id]`, `category/[id]`, `checkout`), UI primitives, markdown-lite renderer; prompt tightened so cards carry the products. Verified: typecheck + build clean (10 routes), SSR smoke of all pages. Browser click-through still recommended.
- **2026-06-24** — Phase 5 bugfix: agent-driven navigation (checkout/product/category) never fired — the nav `useEffect` called `clearPendingNav()` synchronously, re-running the effect whose cleanup `clearTimeout`'d the pending `router.push`. Moved the clear inside the timeout callback. ([ChatInterface.tsx](src/components/chat/ChatInterface.tsx))
- **2026-06-25** — Phase 5 verified in-browser by user: streaming chat, cards, add-to-cart, navigation, images all working. Added gated end-to-end tracer (`src/lib/debug.ts`, `NEXT_PUBLIC_TRACE`) and fixed the placehold.co SVG issue (`images.unoptimized`).
- **2026-06-25** — Phase 6 (personalization & marketing): surfaced recommendation `reason` end-to-end (recommend → tools `productReasons` → orchestrator → `/api/chat` meta → store → `ProductCard`), added "Picked for you" badge + `personalized` Badge tone. Verified: typecheck + build clean; `test:agent` all pass incl. new S5 engine check (5 personalized + 1 marketing).
- **2026-06-25** — Phase 7 (testing & refinement): `test-e2e.ts` + `npm run test:e2e` (empty→popular fallback, invalid-ref/unknown-tool graceful errors, marketing visibility, latency). Hardened `llm.ts` with a 60s request timeout. Verified all API error codes (400/404/200) via curl; build + typecheck + both test scripts clean. Latency ~2.5-6.4s/turn (gateway).
- **2026-06-25** — Phase 8 (deploy prep): `README.md` + `docs/demo_script.md`; serverless-hardened for Vercel — query-embedding failure → keyword fallback (`vector.ts`), Transformers cache → `/tmp` on Vercel (`embeddings.ts`), `/api/chat` `maxDuration=60`. Build + typecheck clean.
- **2026-06-25** — Phase 8 deploy fix: Vercel `/api/chat` 500 — `libonnxruntime.so.1: cannot open shared object file`. Root cause: Next traced onnxruntime-node's `.node` binding but not the native `.so`, and `@huggingface/transformers` was imported at module-load time (so it crashed the route before the keyword fallback). Shipped fix: **lazy** dynamic import of transformers inside `embeddings.ts` `load()` (type-only import at top) so failures are catchable → keyword fallback; `next.config.ts` documents that the native libs exceed Vercel's 250 MB limit and are not bundled, so on Vercel search degraded to keyword until Upstash (8b) replaced it. *Correction (2026-12-01):* this entry originally also claimed `outputFileTracingIncludes` for `onnxruntime-node/bin/**` and an `onnxruntime-node` entry in `serverExternalPackages`; neither was ever committed to `next.config.ts` (git history confirms) — they appear only in this tracker's earlier text.
- **2026-07-09** — Phase 8b verified: Upstash index created (`openai/text-embedding-3-small`, dense, cosine). `npm run migrate:upstash` upserted 56; `npm run test:search` all pass via **Upstash** (scores ~0.72-0.86, metadata category filter clean); dev-server `/api/products/search` confirmed Next runtime uses Upstash (semantic + marketing injection + filter).
- **2026-07-09** — Phase 8b (hosted vector DB): integrated **Upstash Vector** behind the `VectorStore` interface — `vector-upstash.ts` (`UpstashVectorStore`, query-by-text + metadata filters), `migrate-upstash.ts` (`npm run migrate:upstash`), env-based selection in `vector.ts`, env/README updated, `test-search.ts` loads env + reports active store. Typecheck + build clean.
- **2026-07-09** — Phase 8c (scale test): `generate-catalog.ts` (deterministic, seeded) produced **944 SKUs** → `products.generated.json` (1.2MB); `data.ts` concatenates curated + generated (→ 1,000). `validate` now checks the combined catalog (1,000 valid, marketing still 8). `migrate-upstash.ts` (batch 50) upserted all **1,000** to Upstash. New `bench-search.ts`. Verified: relevance holds amid 1,000 distractors (semantic — "wagyu"→wagyu cuts, "grass-fed"→grass-fed), latency avg ~480ms / p50 ~430ms; typecheck + build clean.
- **2026-07-09** — 🚀 **Shipped.** Redeployed to Vercel with `UPSTASH_VECTOR_*` env vars; production verified end-to-end (live hosted vector search confirmed by rising Upstash query counts). All phases 0-8 complete.
- **2026-07-13** — Card ordering (`7f27691`): `order.ts` / `orderProductsByMention` sorts product cards to follow the order the reply names them; `npm run test:order`; card cap 8 → 10.
- **2026-07-14** — Generated-catalog fix (`5adbf60`): products with doubled names corrected in the generator and regenerated.
- **2026-07-16** — Architecture design doc revised to describe the system as built (`336ef8a`).
- **2026-07-17** — Streaming + parallel tools (`5df8563`): real token streaming through `runAgent`'s `onTextDelta`, `reset` flag, `Promise.all` tool execution, fake typing delay removed (`docs/latency-optimization.md`). Measured then: first token ~1.6-1.8 s (did not reproduce on 2026-12-01 — see below).
- **2026-08-27** — Docs refactor (`785a6a1`): `docs/demo_script.md` removed.
- **2026-08-31** — Occasion/audience queries (`3267721`): food-vocabulary prompt + per-course search fan-out, catalog `ItemProfile` vocabulary (e.g. `kids` 1 → 103 products, `teen` 0 → 120), `SIM_FLOOR = 0.70` + keyword fallback, diversification caps, `capByFamily`, card cap 12, `vector-shared.ts`, `verify:index`, `embeddings.json` excluded from the serverless bundle.
- **2026-09-16** — Docs synced to the code (`e9436e7`); `catalog-distribution.md` figures re-verified against the catalog on disk.
- **2026-12-01** — Audit and sync. Docs reviewed against the code; `README.md` rewritten for the Upstash-backed system; `.env.example` un-ignored; default model → `claude-sonnet-5-5` (the deployed model, confirmed in the Vercel environment variables; date of the switch from 4.6 not recorded). Latency re-measured locally (36 turns, distinct prompts): first token ≈ 1 s with no tools, ≈ 6-7 s when searching — the July 1.6-1.8 s figure did not reproduce, and the docs were corrected. Found that repeating one prompt flatters latency ~2×. Found the 06-25 deploy-fix entry above overstated what shipped. Backlog added.
