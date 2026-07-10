# Omaha Steaks Shopping Agent — Development Tracker

A living record of POC build progress so work can resume across sessions.
Plan of record: `C:\Users\PratikKumarSingh\.claude\plans\i-am-going-to-synchronous-coral.md`
Specs: [`docs/`](docs/) — `omaha_usecase.md`, `architecture_design.md`, `implementation_roadmap.md`

## Status legend
⬜ todo  ·  🟡 in progress  ·  ✅ done  ·  ⏸️ blocked

## Current phase
**✅ POC COMPLETE + scaled.** Phases 0-8 shipped to Vercel; retrieval on Upstash Vector (8b). **Phase 8c:** catalog scaled to **1,000 products** and migrated to Upstash — semantic search + latency verified at scale (avg ~480ms, p50 ~430ms). **Remaining: redeploy so prod ships the enlarged catalog file.**

## Phase mapping (tracker ↔ roadmap)

This tracker (build-execution view, Phase 0-8) and `docs/implementation_roadmap.md`
(team-distribution view, Phase 1-7) cover the same work with different numbering.
The tracker is ordered by **build dependency** (data → core libs → agent → API);
the roadmap is ordered for **team hand-off** (API before agent). Same deliverables.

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

> Ordering note: the tracker builds the **session store** inside Phase 2 (core libs)
> and the **agent** (Phase 3) before the **API routes** (Phase 4); the roadmap lists
> API (Phase 3) before agent (Phase 4). Both arrive at identical deliverables.

## Phases

### Phase 0 — Scaffolding & tracker
- [x] `create-next-app` (TS, Tailwind, App Router, `src/`, ESLint)
- [x] Install deps: `@anthropic-ai/sdk`, `@huggingface/transformers`, `zustand`, `zod`, `lucide-react`, `clsx`, `tailwind-merge`, `nanoid`, `tsx` (dev)
- [x] `next.config.ts` → `serverExternalPackages: ['@huggingface/transformers']`
- [x] Folder skeleton (`api/`, `components/`, `lib/`, `scripts/`, `data/`)
- [x] `.env.example` + `.env.local`, `npm run seed` / `typecheck` scripts
- [x] `DEVELOPMENT_TRACKER.md`
- [ ] Verify `npm run dev` boots clean

### Phase 1 — Data layer ✅
- [x] `src/lib/types/index.ts` (Product, Category, CartItem, UserSession, SearchQuery, UserPreferences, NutritionalInfo, AgentMessage, AgentAction) — added `useCases` on Product for embedding text
- [x] `src/data/products.json` — **56 products**, all 7 categories, tags + useCases + ratings, **8 marketing-featured**, 9 bestsellers, 3 new arrivals
- [x] `src/data/categories.json` — 7 categories with subcategories
- [x] Placeholder imagery via `placehold.co` URLs (no binaries committed; hosts allowlisted in `next.config`)
- [x] Verify: `npm run validate` + `npm run typecheck` pass — 50+ products, required fields, category/subcategory referential integrity, 5-10 marketing

### Phase 2 — Core libs ✅ (built behind provider interfaces)
- [x] `src/lib/db/embeddings.ts` — `EmbeddingProvider` interface + `LocalMiniLMProvider` (warm singleton)
- [x] `src/lib/db/data.ts` — cached JSON loaders; embeddings.json missing → graceful null
- [x] `src/lib/db/vector.ts` — `VectorStore` interface + `InMemoryVectorStore` (cosine top-K, filters, keyword fallback below 0.25 threshold)
- [x] `src/scripts/seed-embeddings.ts` → `src/data/embeddings.json` (56 × 384-dim, committed)
- [x] `src/lib/db/products.ts` (getById/byIds/byCategory, getMarketingPool, getPopular, productEmbeddingText)
- [x] `src/lib/db/session.ts` — `SessionStore` interface + in-memory impl (cart, last-10 history, recent-categories derivation, preferences)
- [x] Verify: `npm run typecheck` clean; `npm run seed` wrote vectors; `npm run test:search` — 6/6 checks pass incl. "romantic dinner" → filet/surf&turf and a category-filter override

### Phase 3 — Agent ✅
- [x] `src/lib/agent/llm.ts` — gateway client factory (`getAnthropic()`/`getModel()`, lazy singleton, Bearer auth,  extra-headers); `test-llm.ts` + `npm run test:llm` — gateway verified
- [x] `src/lib/agent/recommend.ts` — search + history-personalization boost + marketing injection (reused by API in Phase 4)
- [x] `src/lib/agent/tools.ts` — 8 tools, Zod-validated, wired to Phase 2; `executeTool` never throws (errors → tool_result)
- [x] `src/lib/agent/prompts.ts` — grounded system prompt (never invent products, marketing/personalization, cart-aware)
- [x] `src/lib/agent/orchestrator.ts` — Sonnet 4.6 tool-use loop → `{ responseText, products, action, suggestions, toolCalls }`
- [x] Verify: `npm run typecheck` clean; `npm run test:agent` — all e2e checks pass (BBQ discovery+marketing, add-to-cart, seafood→steak personalization, navigate, checkout, grounding/no-fabrication)

### Phase 4 — API routes ✅
- [x] `src/lib/api/cart.ts` — shared `cartSnapshot` (items/count/total)
- [x] `/api/session` (POST create, GET fetch/rebind) · `/api/products/search` (reuses `recommendProducts`) · `/api/products/[id]` · `/api/cart` (GET, POST add/remove)
- [x] `/api/chat` — NDJSON stream: `start` → `text` chunks → `meta` (products/action/suggestions/cart) → `done`; graceful `error` event
- [x] Orchestrator fix: products now accumulate + dedupe across tool calls (search-first, cap 8) so UI cards match the reply
- [x] Verify: dev server + curl all routes — session/cart/search/details/404s OK; chat streams 32 chunks + correct meta; cart persists across calls; `npm run typecheck` clean (Node runtime, `force-dynamic`)

### Phase 5 — Frontend ✅
- [x] `src/lib/utils.ts` (cn, formatPrice) + UI primitives `Button`, `Badge`
- [x] `src/lib/store/useStore.ts` — Zustand: session init, NDJSON `/api/chat` stream consumer, cart ops, nav, localStorage session mirror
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
- [x] Latency measured: full agent turns ~2.5-6.4s (gateway round-trips); local vector search sub-ms; streamed UI keeps perceived latency low — documented honestly (doc's <2s = the search step)
- [x] Verify: `npm run test:agent` (5 scenarios) + `npm run test:e2e` (edge+latency) pass; `npm run typecheck` + `npm run build` clean

### Phase 8 — Deploy & demo prep 🟡
- [x] `README.md` (setup/env/scripts/layout/deploy + post-deploy checklist + known limits)
- [x] `docs/demo_script.md` (5 scenarios + presenter warm-up + safety notes)
- [x] **Embeddings-on-Vercel decision: semantic with graceful keyword fallback.** `vector.ts` now falls back to keyword search if query embedding fails in the serverless runtime; Transformers cache → `/tmp` on Vercel (`embeddings.ts`); `/api/chat` `maxDuration = 60`
- [x] Verify: `npm run typecheck` + `npm run build` clean (10 routes)
- [x] **Deployed to Vercel** + env vars set (`ANTHROPIC_*` + `UPSTASH_VECTOR_*`); retrieval on Upstash so the function is under the size limit
- [x] **Production verified end-to-end** (2026-07-09) — chat/cards/cart/navigation working; Upstash query count rising confirms live hosted search

## Decisions log
| Decision | Choice |
|---|---|
| LLM | Claude Sonnet 4.6 via `@anthropic-ai/sdk` through an **org Anthropic-native gateway** — `baseURL` (`ANTHROPIC_BASE_URL`) + Bearer `authToken` (`ANTHROPIC_AUTH_TOKEN`); model via `ANTHROPIC_MODEL`. Client factory: `src/lib/agent/llm.ts` (swap-one-file for direct API/Bedrock). No `sk-ant` key. |
| Embeddings | Local Transformers.js, `Xenova/all-MiniLM-L6-v2` (384-dim) |
| Vector store | In-memory cosine, product vectors precomputed at seed time |
| Session/cart | In-memory keyed by sessionId + client localStorage mirror |
| Hosting | Vercel |
| Build cadence | Phase-gated; pause for review at each milestone |
| **Framework versions** | **Next.js 16.2.9 / React 19.2.4** (latest stable) instead of the doc's 14/18 — same App Router patterns; chosen for a fresh greenfield. |
| **Provider abstraction (scalability)** | Retrieval built behind `EmbeddingProvider`, `VectorStore`, `SessionStore` **interfaces**. POC ships local/in-memory impls; production swaps to hosted embeddings + managed ANN vector DB (pgvector/Pinecone/Qdrant) + reranker + Redis — each a single-file change. RAG+tool-calling pattern already scales (LLM only sees top-K). |
| **Hosted vector DB (Phase 8b)** | **Upstash Vector** (free, HTTP, built-in embeddings) via `UpstashVectorStore` — selected in `vector.ts` when `UPSTASH_VECTOR_REST_URL` is set, else local in-memory MiniLM. Fixes the Vercel 250MB limit (no onnxruntime in the function) and demonstrates the production retrieval swap. Catalog stays in `products.json`; Upstash = retrieval only. |

## Env vars required
- `ANTHROPIC_BASE_URL` (gateway root; SDK calls `${baseURL}/v1/messages`) · `ANTHROPIC_AUTH_TOKEN` (Bearer; secret) · `ANTHROPIC_MODEL` (default `claude-sonnet-4-6`) · `ANTHROPIC_EXTRA_HEADERS` (optional JSON) · `NEXT_PUBLIC_APP_URL`
- ⚠️ Do **not** set `ANTHROPIC_API_KEY` in gateway mode (API rejects key + token together).

## How to run / verify
- `npm run dev` — dev server (http://localhost:3000)
- `npm run seed` — precompute product embeddings (Phase 2+)
- `npm run validate` — validate catalog integrity (Phase 1+)
- `npm run test:search` — semantic search smoke test (Phase 2+)
- `npm run test:llm` — gateway connectivity smoke test (Phase 3+)
- `npm run test:agent` — agent end-to-end scenarios (Phase 3+; live gateway)
- `npm run test:e2e` — edge/resilience + latency timing (Phase 7+; live gateway)
- `npm run typecheck` — TS check · `npm run build` — production build

## Changelog
- **2026-06-16** — Phase 0: scaffolded Next.js 16/React 19 project, installed deps, configured `next.config`, folder skeleton, env files, seed/typecheck scripts, created this tracker.
- **2026-06-16** — Phase 1: domain types (`src/lib/types/index.ts`), 56-product catalog + 7 categories (`src/data/*.json`), `validate-catalog.ts` + `npm run validate`. Verified: typecheck clean, validation passes (56 products, 8 marketing).
- **2026-06-16** — Phase 2: retrieval core behind `EmbeddingProvider`/`VectorStore`/`SessionStore` interfaces (`src/lib/db/*`), seed script wrote `embeddings.json` (56×384-dim, ~13s), `test-search.ts` + `npm run test:search`. Verified: typecheck clean, 6/6 semantic-search checks pass (incl. romantic-dinner example + category-filter override).
- **2026-06-16** — Phase 3 (LLM integration): `src/lib/agent/llm.ts` gateway client factory (Anthropic-native gateway, Bearer auth), `.env` switched to `ANTHROPIC_BASE_URL`/`ANTHROPIC_AUTH_TOKEN`, `test-llm.ts` + `npm run test:llm`. Verified: live gateway call OK (served `claude-sonnet-4-6`, "pong").
- **2026-06-19** — Phase 3 (agent): `recommend.ts`, `tools.ts` (8 tools), `prompts.ts`, `orchestrator.ts` + `test-agent.ts`/`npm run test:agent`. Verified end-to-end on the live gateway: discovery+marketing, add-to-cart, seafood→steak personalization, product navigation, checkout, and grounded refusal (no fabrication).
- **2026-06-24** — Phase 3 Agent Gateway debug: gateway is **LiteLLM**; correct `ANTHROPIC_BASE_URL` = `https://api.nextgen-beta.ica.ibm.com/ica` (**no `/v1`** — SDK appends `/v1/messages`; a trailing `/v1` caused doubled-path 404s). `llm.ts` now normalizes the base URL (strips trailing `/v1`+slash) and `test-llm.ts` warns when OS env vars override `.env.local` (Node's env-file loader does not override existing shell vars). Fixed `.env.local` base + replaced an invalid token with the valid gateway key.
- **2026-06-24** — Phase 4 (API routes): `src/lib/api/cart.ts` + `/api/{session,products/search,products/[id],cart,chat}`. `/api/chat` streams NDJSON via `runAgent`. Orchestrator now accumulates+dedupes products (search-first, cap 8). Verified by curling every route against the dev server (incl. streamed chat + cart persistence); typecheck clean.
- **2026-06-24** — Phase 5 (frontend): Zustand store (NDJSON stream consumer + cart + nav), chat UI (`ChatInterface`/`MessageList`/`MessageInput`/`ProductCard`), cart drawer (`CartSidebar`/`CartItem`), stub pages (`product/[id]`, `category/[id]`, `checkout`), UI primitives, markdown-lite renderer; prompt tightened so cards carry the products. Verified: typecheck + build clean (10 routes), SSR smoke of all pages. Browser click-through still recommended.
- **2026-06-24** — Phase 5 bugfix: agent-driven navigation (checkout/product/category) never fired — the nav `useEffect` called `clearPendingNav()` synchronously, re-running the effect whose cleanup `clearTimeout`'d the pending `router.push`. Moved the clear inside the timeout callback. ([ChatInterface.tsx](src/components/chat/ChatInterface.tsx))
- **2026-06-25** — Phase 5 verified in-browser by user: streaming chat, cards, add-to-cart, navigation, images all working. Added gated end-to-end tracer (`src/lib/debug.ts`, `NEXT_PUBLIC_TRACE`) and fixed the placehold.co SVG issue (`images.unoptimized`).
- **2026-06-25** — Phase 6 (personalization & marketing): surfaced recommendation `reason` end-to-end (recommend → tools `productReasons` → orchestrator → `/api/chat` meta → store → `ProductCard`), added "Picked for you" badge + `personalized` Badge tone. Verified: typecheck + build clean; `test:agent` all pass incl. new S5 engine check (5 personalized + 1 marketing).
- **2026-06-25** — Phase 7 (testing & refinement): `test-e2e.ts` + `npm run test:e2e` (empty→popular fallback, invalid-ref/unknown-tool graceful errors, marketing visibility, latency). Hardened `llm.ts` with a 60s request timeout. Verified all API error codes (400/404/200) via curl; build + typecheck + both test scripts clean. Latency ~2.5-6.4s/turn (gateway).
- **2026-06-25** — Phase 8 (deploy prep): `README.md` + `docs/demo_script.md`; serverless-hardened for Vercel — query-embedding failure → keyword fallback (`vector.ts`), Transformers cache → `/tmp` on Vercel (`embeddings.ts`), `/api/chat` `maxDuration=60`. Build + typecheck clean. Code/docs deploy-ready;
- **2026-06-25** — Phase 8 deploy fix: Vercel `/api/chat` 500 — `libonnxruntime.so.1: cannot open shared object file`. Root cause: Next traced onnxruntime-node's `.node` binding but not the native `.so`, and `@huggingface/transformers` was imported at module-load time (so it crashed the route before the keyword fallback). Fix: (1) **lazy** dynamic import of transformers inside `embeddings.ts` `load()` (type-only import at top) so failures are catchable → keyword fallback; (2) `outputFileTracingIncludes` bundles `onnxruntime-node/bin/**` into the chat + search functions; (3) `onnxruntime-node` added to `serverExternalPackages`. Build + typecheck + `test:search` clean locally.
- **2026-07-09** — Phase 8b verified: Upstash index created (`openai/text-embedding-3-small`, dense, cosine). `npm run migrate:upstash` upserted 56; `npm run test:search` all pass via **Upstash** (scores ~0.72-0.86, metadata category filter clean); dev-server `/api/products/search` confirmed Next runtime uses Upstash (semantic + marketing injection + filter). **Remaining: add `UPSTASH_VECTOR_*` to Vercel + redeploy.**
- **2026-07-09** — Phase 8b (hosted vector DB): integrated **Upstash Vector** behind the `VectorStore` interface — `vector-upstash.ts` (`UpstashVectorStore`, query-by-text + metadata filters), `migrate-upstash.ts` (`npm run migrate:upstash`), env-based selection in `vector.ts`, env/README updated, `test-search.ts` loads env + reports active store. Typecheck + build clean.
- **2026-07-09** — Phase 8c (scale test): `generate-catalog.ts` (deterministic, seeded) produced **944 SKUs** → `products.generated.json` (1.2MB); `data.ts` concatenates curated + generated (→ 1,000). `validate` now checks the combined catalog (1,000 valid, marketing still 8). `migrate-upstash.ts` (batch 50) upserted all **1,000** to Upstash. New `bench-search.ts`. Verified: relevance holds amid 1,000 distractors (semantic — "wagyu"→wagyu cuts, "grass-fed"→grass-fed), latency avg ~480ms / p50 ~430ms; typecheck + build clean. **Redeploy to ship the enlarged catalog to prod.**
- **2026-07-09** — 🚀 **Shipped.** Redeployed to Vercel with `UPSTASH_VECTOR_*` env vars; production verified end-to-end (live hosted vector search confirmed by rising Upstash query counts). All phases 0-8 complete.