# Omaha Steaks Shopping Agent — Development Tracker

A living record of POC build progress so work can resume across sessions.
Plan of record: `C:\Users\PratikKumarSingh\.claude\plans\i-am-going-to-synchronous-coral.md`
Specs: [`docs/`](docs/) — `omaha_usecase.md`, `architecture_design.md`, `implementation_roadmap.md`

## Status legend
⬜ todo  ·  🟡 in progress  ·  ✅ done  ·  ⏸️ blocked

## Current phase
**Phase 2 — Core libs** ✅ done → next: **Phase 3 — Agent** (awaiting go-ahead; needs `ANTHROPIC_API_KEY`)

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

### Phase 3 — Agent ⬜
- [ ] `src/lib/agent/tools.ts` (8 tools)
- [ ] `src/lib/agent/prompts.ts` (system prompt, grounding, marketing/personalization)
- [ ] `src/lib/agent/orchestrator.ts` (Claude Sonnet 4.6 tool-use loop, marketing injection, history boosting)
- [ ] Verify: node harness runs a query end-to-end

### Phase 4 — API routes ⬜
- [ ] `/api/session`, `/api/chat` (streamed), `/api/products/search`, `/api/products/[id]`, `/api/cart`
- [ ] Verify: REST calls + streaming chat

### Phase 5 — Frontend ⬜
- [ ] Zustand store; ChatInterface, MessageList, MessageInput, ProductCard
- [ ] CartSidebar/CartItem; navigation to stub pages; suggested-question chips
- [ ] Stub pages: `product/[id]`, `category/[id]`, `checkout`
- [ ] Verify: full conversational flow in browser

### Phase 6 — Personalization & marketing ⬜
- [ ] Search-history tracking on every search, preference/category boosting, NL marketing mentions
- [ ] Verify: 3 architecture demo scenarios behave as scripted

### Phase 7 — Testing & refinement ⬜
- [ ] Run roadmap's 5 e2e scenarios, error handling, popular-fallback, loading states
- [ ] Verify: all pass, no console errors, <2s typical latency

### Phase 8 — Deploy & demo prep ⬜
- [ ] `README.md`, `demo_script.md`, Vercel deploy + env vars, post-deploy checklist
- [ ] Decide Vercel embeddings strategy (vector vs hybrid fallback) — see risk
- [ ] Verify: production URL works end-to-end

## Decisions log
| Decision | Choice |
|---|---|
| LLM | Claude Sonnet 4.6 (`@anthropic-ai/sdk`), `ANTHROPIC_API_KEY` |
| Embeddings | Local Transformers.js, `Xenova/all-MiniLM-L6-v2` (384-dim) |
| Vector store | In-memory cosine, product vectors precomputed at seed time |
| Session/cart | In-memory keyed by sessionId + client localStorage mirror |
| Hosting | Vercel |
| Build cadence | Phase-gated; pause for review at each milestone |
| **Framework versions** | **Next.js 16.2.9 / React 19.2.4** (latest stable) instead of the doc's 14/18 — same App Router patterns; chosen for a fresh greenfield. |
| **Provider abstraction (scalability)** | Retrieval built behind `EmbeddingProvider`, `VectorStore`, `SessionStore` **interfaces**. POC ships local/in-memory impls; production swaps to hosted embeddings + managed ANN vector DB (pgvector/Pinecone/Qdrant) + reranker + Redis — each a single-file change. RAG+tool-calling pattern already scales (LLM only sees top-K). |

## Env vars required
- `ANTHROPIC_API_KEY` (required from Phase 3) · `ANTHROPIC_MODEL` (default `claude-sonnet-4-6`) · `NEXT_PUBLIC_APP_URL`

## How to run / verify
- `npm run dev` — dev server (http://localhost:3000)
- `npm run seed` — precompute product embeddings (Phase 2+)
- `npm run validate` — validate catalog integrity (Phase 1+)
- `npm run test:search` — semantic search smoke test (Phase 2+)
- `npm run typecheck` — TS check · `npm run build` — production build

## Changelog
- **2026-06-16** — Phase 0: scaffolded Next.js 16/React 19 project, installed deps, configured `next.config`, folder skeleton, env files, seed/typecheck scripts, created this tracker.
- **2026-06-16** — Phase 1: domain types (`src/lib/types/index.ts`), 56-product catalog + 7 categories (`src/data/*.json`), `validate-catalog.ts` + `npm run validate`. Verified: typecheck clean, validation passes (56 products, 8 marketing).
- **2026-06-16** — Phase 2: retrieval core behind `EmbeddingProvider`/`VectorStore`/`SessionStore` interfaces (`src/lib/db/*`), seed script wrote `embeddings.json` (56×384-dim, ~13s), `test-search.ts` + `npm run test:search`. Verified: typecheck clean, 6/6 semantic-search checks pass (incl. romantic-dinner example + category-filter override).
