# Omaha Steaks Shopping Agent — POC

An AI shopping assistant for the Omaha Steaks catalog: natural-language product
discovery (semantic search), add-to-cart, navigation, search-history
personalization, and marketing-product injection — delivered as a streaming chat
UI. Built with a hybrid **RAG + tool-calling** agent.

> Proof-of-concept. See [`docs/`](docs/) for the use case, architecture, and the
> phased implementation roadmap, and [`DEVELOPMENT_TRACKER.md`](DEVELOPMENT_TRACKER.md)
> for build status.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS |
| Agent | Claude **Sonnet 4.6** via `@anthropic-ai/sdk` through an org **Anthropic-native gateway** (tool-calling loop) |
| Embeddings | **Local** Transformers.js (`Xenova/all-MiniLM-L6-v2`, 384-dim) |
| Vector search | **In-memory** cosine over precomputed vectors + keyword/tag fallback |
| State | Zustand (client) · in-memory session store (server) |
| Hosting | Vercel |

The retrieval layer sits behind `EmbeddingProvider` / `VectorStore` /
`SessionStore` interfaces — swap the POC's local/in-memory impls for hosted
embeddings + a managed vector DB + Redis in production by changing one file each.

## Prerequisites

- Node.js 20+
- Access to an Anthropic-native LLM gateway (base URL + Bearer token) with a
  Claude Sonnet model available.

## Setup

```bash
npm install
cp .env.example .env.local   # then fill in the gateway values (below)
npm run seed                 # precompute product embeddings → src/data/embeddings.json
npm run dev                  # http://localhost:3000
```

### Environment variables (`.env.local`)

| Var | Required | Notes |
|---|---|---|
| `ANTHROPIC_BASE_URL` | yes | Gateway root. The SDK calls `${ANTHROPIC_BASE_URL}/v1/messages` (do **not** include `/v1`). |
| `ANTHROPIC_AUTH_TOKEN` | yes | Sent as `Authorization: Bearer <token>`. Secret — never commit. |
| `ANTHROPIC_MODEL` | no | Model id (default `claude-sonnet-4-6`). |
| `ANTHROPIC_EXTRA_HEADERS` | no | JSON of extra headers for tenant/project routing. |
| `UPSTASH_VECTOR_REST_URL` | no | Upstash Vector index REST URL. When set, search uses the hosted vector DB instead of the local model (**required for Vercel**). |
| `UPSTASH_VECTOR_REST_TOKEN` | no | Upstash Vector REST token. |
| `NEXT_PUBLIC_APP_URL` | no | Base URL for navigation links (set to the deployed URL in prod). |
| `NEXT_PUBLIC_TRACE` | no | `1` to print end-to-end data-flow traces (browser + terminal); `0` to silence. |

> Do **not** set `ANTHROPIC_API_KEY` in gateway mode — sending both a key and an
> auth token is rejected by the API.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run seed` | Precompute product embeddings → `src/data/embeddings.json` |
| `npm run validate` | Validate the mock catalog (counts, fields, referential integrity) |
| `npm run test:search` | Semantic-search smoke test |
| `npm run test:llm` | Gateway connectivity check (1-token call) |
| `npm run test:agent` | Agent end-to-end demo scenarios (live gateway) |
| `npm run test:e2e` | Edge/resilience checks + latency timing (live gateway) |
| `npm run typecheck` | `tsc --noEmit` |

## Project layout

```
src/
  app/            # pages + API routes (chat, session, products, cart) + stub product/category/checkout pages
  components/     # chat UI, cart drawer, product cards, UI primitives
  lib/
    agent/        # llm (gateway client), tools, prompts, orchestrator, recommend
    db/           # embeddings, vector store, products, session  (provider interfaces)
    api/          # cart serialization
    store/        # Zustand client store
  data/           # products.json, categories.json, embeddings.json (committed)
  scripts/        # seed + test/verify scripts
docs/             # use case, architecture, roadmap, demo script, orchestrator flow
```

## Deploy to Vercel

The catalog **and embeddings are committed** (`src/data/embeddings.json`), so no
build-time seeding is required. Only the user's query is embedded at runtime; if
the local model can't load in the serverless runtime, search **degrades
gracefully to keyword/tag matching** (the app never hard-fails on search).

### Steps (Vercel CLI)

```bash
npm i -g vercel          # or use: npx vercel
vercel login
vercel                   # first run: link/create the project, accept defaults
# set environment variables (Production + Preview):
vercel env add ANTHROPIC_BASE_URL
vercel env add ANTHROPIC_AUTH_TOKEN
vercel env add ANTHROPIC_MODEL
vercel env add UPSTASH_VECTOR_REST_URL      # required on Vercel (hosted search)
vercel env add UPSTASH_VECTOR_REST_TOKEN
# optional: NEXT_PUBLIC_APP_URL (set to your vercel URL), NEXT_PUBLIC_TRACE=0
vercel --prod            # deploy to production
```

You can also import the Git repo in the Vercel dashboard and set the same env
vars under **Settings → Environment Variables**. `.env.local` is **not** uploaded.

### Post-deploy checklist

- [ ] App loads; chat streams a reply
- [ ] Product cards render (images via `placehold.co`)
- [ ] Add-to-cart updates the cart drawer
- [ ] Navigation (product/category/checkout) works
- [ ] No server errors in Vercel logs
- [ ] (Optional) "warm up" search once before a live demo — the first request may
      cold-start the embedding model; subsequent requests are fast

### Notes / known POC limitations

- **Sessions/cart are in-memory** per server instance — they reset on restart and
  aren't shared across serverless instances. The client mirrors the session id in
  `localStorage`. Fine for a demo; production would use Redis/Postgres.
- **First-request latency** on a cold serverless instance can include a model
  download; the streamed UI keeps it tolerable, and keyword fallback covers
  failures. For guaranteed low latency + best relevance, swap `EmbeddingProvider`
  to a hosted embedding model and `VectorStore` to a managed vector DB (the
  interfaces are already in place).
