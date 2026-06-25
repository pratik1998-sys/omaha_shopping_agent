# Omaha Steaks Shopping Agent — Demo Script

A 5–7 minute walkthrough that showcases the four headline capabilities:
**intelligent discovery, contextual cart actions, personalization, and marketing
injection** — plus navigation. Each scenario lists what to type and what to point
out.

## Before you start (presenter setup)

1. App is deployed (or `npm run dev`) and the LLM gateway env vars are set.
2. **Warm up**: send one search (e.g. *"show me steaks"*) and wait for the reply.
   This loads the embedding model so the live demo is fast.
3. Start from a fresh browser tab (clears the in-memory session) so the
   personalization story builds from scratch. Optional: set `NEXT_PUBLIC_TRACE=0`
   so the console is quiet.

---

## Scenario 1 — Intelligent discovery + marketing injection

**Type:** `I'm planning a BBQ for 10 people this weekend`

**Point out:**
- The agent understood intent (a *crowd BBQ*), not just keywords — it returns
  variety packs, burgers, and bulk cuts via **semantic search**.
- One card shows a **Featured** badge — a marketing product injected into the
  results, and the agent mentions it naturally ("our Grill Master Collection…").
- The reply is conversational; the products render as **cards** below it.

**Then type:** `tell me more about the grill master collection`
- The agent pulls full details (description, rating) for that specific item.

---

## Scenario 2 — Contextual add-to-cart

**Type:** `add it to my cart`

**Point out:**
- The agent resolves the **reference** ("it") to the product just discussed and
  adds it — no product id needed.
- The **cart drawer** updates live (count + total); a friendly confirmation.

**Then type:** `what sides would go well with this?`
- Natural follow-up; the agent suggests complementary sides.

---

## Scenario 3 — Personalization from search history

**Type:** `show me some seafood` → wait for results
**Then type:** `actually, show me surf and turf`

**Point out:**
- On the second search, seafood-category cards now carry a **"Picked for you"**
  badge — boosted because the visitor just browsed seafood.
- The agent verbalizes it too ("since you've been looking at seafood, you might
  love our surf & turf…"). This is **search-history personalization** in action.

> Why two steps: personalization is driven by *prior* searches (per the
> architecture), so the badge appears on the **second** related search, not the
> first cold one.

---

## Scenario 4 — Smart navigation + checkout

**Type:** `take me to the ribeye 4-pack page`
- The agent navigates to the **product page** (real route).

**Type (back in chat):** `I'm ready to check out`
- The agent takes you to the **checkout page** showing the cart total.

---

## Scenario 5 — Graceful boundaries (optional, builds trust)

**Type:** `do you sell live unicorns?`

**Point out:**
- The agent **doesn't fabricate** products — it politely declines and steers back
  to the real catalog. This is the grounding guardrail (it can only surface
  products that came from a tool call).

---

## Talking points / what's under the hood

- **Hybrid RAG + tool-calling**: the LLM never sees the whole catalog — it calls a
  semantic-search tool and only reasons over the top results, so this scales to a
  large catalog.
- **Local embeddings** (no extra vendor) for the POC; the retrieval layer is
  behind interfaces, so production swaps to a managed vector DB + hosted
  embeddings with a one-file change.
- **Streaming** responses for a responsive feel.
- **Personalization + marketing** are real behaviors (history-boosted ranking,
  injected featured items), surfaced visibly via badges.

## If something goes wrong (live-demo safety)

- Slow first reply → the model is cold-starting; it warms up after one request
  (hence the warm-up step).
- If the gateway hiccups, the chat shows a graceful "please try again" message
  rather than breaking — just resend.
- Search still works even if semantic embeddings are unavailable (keyword
  fallback).
