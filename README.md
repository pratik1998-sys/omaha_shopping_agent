# Omaha Steaks Shopping Agent — POC

An AI shopping assistant for the Omaha Steaks catalog: natural-language product
discovery (semantic search), add-to-cart, navigation, search-history
personalization, and marketing-product injection — delivered as a streaming chat
UI. Built with a hybrid **RAG + tool-calling** agent.

> Proof-of-concept. [`docs/architecture_design.md`](docs/architecture_design.md) is
> the engineering source of truth for the system **as built**;
> [`docs/agent-orchestrator-flow.md`](docs/agent-orchestrator-flow.md) walks through
> one agent turn. [`docs/implementation_roadmap.md`](docs/implementation_roadmap.md)
> is the *original pre-build plan* (it names tools the project does not use), and
> [`DEVELOPMENT_TRACKER.md`](DEVELOPMENT_TRACKER.md) records build status.

## How it works

`POST /api/chat` runs one agent turn: Claude calls up to 8 Zod-validated tools in a
loop (max 6 steps), and the reply streams back to the browser as NDJSON.
`search_products` → `recommendProducts` queries the vector index, personalizes from
the session's recent categories, caps near-duplicate pack-size/grade variants, and
injects one marketing item; full product records are then hydrated from the catalog
JSON. The model only ever sees the top-K results, never the whole catalog.

## Stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS v4 |
| Agent | Claude **Sonnet 5.5** via `@anthropic-ai/sdk` through an org **Anthropic-native gateway** (custom tool-use loop, real token streaming) |
| Vector search | **Upstash Vector** (hosted, built-in embedding model, server-side query embedding) with a keyword/tag fallback when no confident match |
| Local-dev fallback | In-memory cosine over precomputed **MiniLM** vectors (`Xenova/all-MiniLM-L6-v2`, 384-dim), used only when `UPSTASH_VECTOR_REST_URL` is unset |
| Catalog | JSON record store — 1,000 products (56 curated + 944 generated), 7 categories / 31 subcategories |
| State | Zustand (client) · in-memory session store (server) |
| Hosting | Vercel |

Retrieval, sessions and the LLM client each sit behind a swap point
(`VectorStore` / `EmbeddingProvider`, `SessionStore`, `getAnthropic()`), so a
production swap (managed ANN + hosted embeddings, Redis/Postgres, direct Anthropic
or Bedrock) is a change to one file each.

## Prerequisites

- Node.js **20.12+** (Next 16 needs 20.9+; the scripts use `process.loadEnvFile`).
- Access to an Anthropic-native LLM gateway (base URL + Bearer token) with a Claude
  Sonnet model available.
- For hosted search (**required on Vercel**): an Upstash Vector index created
  **with a built-in embedding model**.

## Setup

```bash
npm install
cp .env.example .env.local   # PowerShell: Copy-Item .env.example .env.local
# fill in ANTHROPIC_BASE_URL + ANTHROPIC_AUTH_TOKEN (see below)
npm run dev                  # http://localhost:3000
```

Then pick a search backend:

- **Hosted search (matches production).** Add `UPSTASH_VECTOR_REST_URL` and
  `UPSTASH_VECTOR_REST_TOKEN` to `.env.local`, then index the catalog once:

  ```bash
  npm run migrate:upstash      # upsert all 1,000 products (Upstash embeds server-side)
  npm run verify:index         # confirm the index matches the catalog on disk
  ```

- **Local fallback (zero setup).** Leave the `UPSTASH_*` vars unset. Search uses the
  committed `src/data/embeddings.json` with the local MiniLM model (downloaded on
  first query). Run `npm run seed` only if you change the catalog.

### Environment variables (`.env.local`)

| Var | Required | Notes |
|---|---|---|
| `ANTHROPIC_BASE_URL` | yes | Gateway root. The SDK calls `${ANTHROPIC_BASE_URL}/v1/messages` (do **not** include `/v1`; a trailing `/v1` is stripped with a warning). |
| `ANTHROPIC_AUTH_TOKEN` | yes | Sent as `Authorization: Bearer <token>`. Secret — never commit. |
| `ANTHROPIC_MODEL` | no | Model id (default `claude-sonnet-5-5`). |
| `ANTHROPIC_EXTRA_HEADERS` | no | JSON of extra headers for tenant/project routing. |
| `UPSTASH_VECTOR_REST_URL` | no locally, **yes on Vercel** | Upstash Vector index REST URL. When set, search uses the hosted index instead of the local model. |
| `UPSTASH_VECTOR_REST_TOKEN` | with the URL | Upstash Vector REST token. |
| `NEXT_PUBLIC_APP_URL` | no | Base URL for navigation links (set to the deployed URL in prod). |
| `NEXT_PUBLIC_TRACE` | no | `1` to print end-to-end data-flow traces (browser + terminal); `0` to silence. |

> Do **not** set `ANTHROPIC_API_KEY` in gateway mode — sending both a key and an
> auth token is rejected by the API.
>
> `.env.example` is the committed template (placeholders only). Real values go in
> `.env.local`, which is git-ignored.

## Scripts

### Offline — safe to run anywhere

| Command | What it does |
|---|---|
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm run validate` | Validate the combined catalog (required fields, referential integrity, marketing count, every category populated) |
| `npm run test:order` | Unit test for reply-order card sorting (`orderProductsByMention`) |
| `npm run generate:catalog` | Regenerate `products.generated.json` (deterministic, seeded) |
| `npm run seed` | Recompute local MiniLM vectors → `src/data/embeddings.json` (local fallback only; downloads the model on first run) |
| `npm run dev` / `build` / `start` | Dev server / production build / serve |

### Need credentials — hit Upstash

| Command | What it does |
|---|---|
| `npm run migrate:upstash` | Upsert every catalog product into the Upstash index (`-- --reset` clears it first). **Required after any catalog edit.** |
| `npm run verify:index` | Diff each indexed text against the catalog; exits non-zero on drift |
| `npm run test:search` | Semantic-search smoke test (uses Upstash if configured, else local) |
| `npm run bench:search` | Retrieval latency benchmark (avg / p50 / p95) |

### Need the LLM gateway — spend tokens on a shared, rate-limited key

| Command | What it does |
|---|---|
| `npm run test:llm` | Gateway connectivity check (1-token call) |
| `npm run test:agent` | Agent end-to-end demo scenarios |
| `npm run test:e2e` | Edge/resilience checks + latency timing |

## Catalog workflow

The catalog is indexed by **food**, not audience, and Upstash embeds the composed
text server-side. Editing a product (or regenerating the catalog) without
re-indexing leaves retrieval scoring against the **old** text, silently:

```bash
npm run generate:catalog   # only if you changed the generator
npm run validate
npm run migrate:upstash    # required after any catalog change
npm run verify:index       # confirm no drift
```

Add `-- --reset` to `migrate:upstash` only when product **ids** disappear. See
[`docs/catalog-distribution.md`](docs/catalog-distribution.md) for the distribution
and the occasion/audience vocabulary notes.

## Project layout

```
src/
  app/
    api/          # chat (NDJSON stream), session, cart, products/search, products/[id]
    product/[id], category/[id], checkout     # stub destination pages
  components/     # chat/ (ChatInterface, MessageList, MessageInput, ProductCard),
                  # cart/ (CartSidebar, CartItem), product/, ui/ (Button, Badge)
  lib/
    agent/        # llm (gateway client), tools, prompts, orchestrator, recommend, order
    db/           # data (JSON loaders), products (accessors + variant families),
                  # vector (+ vector-shared, vector-upstash), embeddings, session
    api/          # cart serialization
    store/        # Zustand client store (NDJSON stream consumer)
    types/ · utils.ts · debug.ts
  data/           # products.json (56 curated), products.generated.json (944),
                  # categories.json, embeddings.json (local-fallback vectors)
  scripts/        # catalog generate/validate, Upstash migrate/verify, seed, tests, bench
docs/             # architecture (as built + client summary), orchestrator flow,
                  # catalog distribution, latency, use case, original roadmap
```

## Deploy to Vercel

Hosted search is **required** on Vercel: the local embedding model's native
libraries exceed the 250 MB function limit, so `next.config.ts` excludes
`embeddings.json` from the serverless bundle and the app relies on Upstash. The
catalog JSON ships with the build.

### Steps (Vercel CLI)

```bash
npm run migrate:upstash && npm run verify:index   # index must match the catalog you deploy

npm i -g vercel          # or use: npx vercel
vercel login
vercel                   # first run: link/create the project, accept defaults
# set environment variables (Production + Preview):
vercel env add ANTHROPIC_BASE_URL
vercel env add ANTHROPIC_AUTH_TOKEN
vercel env add ANTHROPIC_MODEL
vercel env add UPSTASH_VECTOR_REST_URL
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
- [ ] Search is semantic: no `[vector-upstash] … using keyword fallback` warnings for
      ordinary queries in the Vercel logs, and the Upstash query count is rising
- [ ] No server errors in Vercel logs

### Known POC limitations

- **Sessions and carts are in-memory** per server instance: they reset on restart or
  cold start and aren't shared across serverless instances. The browser keeps only
  the **session id** in `localStorage` (not the cart), so after a reset the cart and
  search history come back empty. Production would use Redis/Postgres.
- **`/api/chat` has no authentication or rate limiting**, and each call spends
  gateway tokens. Add both (e.g. via `proxy.ts`) before exposing the URL publicly.
- **The gateway key is shared and rate-limited** per minute; use a dedicated or
  raised-limit key for load testing.
- **Checkout is a demo** (no payment, no order system) and product images are
  `placehold.co` placeholders.
- **Turn latency is dominated by gateway round-trips.** Measured locally on
  2026-12-01 (`claude-sonnet-5-5`): the first token arrives in ~1 s when no tool is
  called, but ~6–7 s when the agent searches first (two sequential round-trips),
  and the reply then arrives almost at once. During that wait the chat shows only
  typing dots (no "Searching…" status yet). The gateway already caches the prompt
  prefix. See [`docs/latency-optimization.md`](docs/latency-optimization.md).
