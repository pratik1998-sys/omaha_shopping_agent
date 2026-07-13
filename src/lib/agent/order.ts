// Align the product-grid order with the agent's conversational reply.
//
// The grid order is otherwise mechanical (tool-call order + search ranking +
// marketing injection), which can disagree with the order the model *names*
// products in its prose — reading as a bug. This pure helper re-sorts the
// surfaced products by the order they are first mentioned in the reply text,
// so the cards on screen follow the recommendation the user just read.
//
// It never adds or drops products; products the reply doesn't name keep their
// original relative order at the tail.
import type { Product } from "../types";

/** Lowercase, strip punctuation, collapse whitespace → a match-friendly form. */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Generic packaging / marketing words that don't uniquely identify a product,
// so they're excluded when anchoring on a single distinctive token.
const STOPWORDS = new Set([
  "the", "and", "with", "of", "for", "a", "an",
  "pack", "count", "ct", "set", "box", "gift", "assortment", "sampler",
  "collection", "premium", "classic", "gourmet", "deluxe", "signature",
  "oz", "lb", "lbs", "piece", "pieces", "pc", "pcs", "size",
]);

/** Content tokens of a name: length ≥ 3, not a pure number, not a stopword. */
function contentTokens(normName: string): string[] {
  return normName.split(" ").filter((t) => t.length >= 3 && !/^\d+$/.test(t) && !STOPWORDS.has(t));
}

/**
 * Re-order `products` so that products named earlier in `replyText` come first.
 * Un-named products retain their original relative order at the end.
 *
 * Matching (conservative — a miss just means "not named", never a wrong move):
 *  1. Full normalized product name appears in the reply → that index.
 *  2. Else, a token that is UNIQUE to this product among the set appears → its
 *     earliest index. (Shared words like "steak"/"pack" never anchor, so
 *     ambiguous items are left where they were rather than mis-ordered.)
 */
export function orderProductsByMention(products: Product[], replyText: string): Product[] {
  if (products.length < 2 || !replyText?.trim()) return products;

  const text = normalize(replyText);

  // Token frequency across the surfaced set → which tokens are distinctive.
  const tokensByProduct = products.map((p) => contentTokens(normalize(p.name)));
  const freq = new Map<string, number>();
  for (const toks of tokensByProduct) {
    for (const t of new Set(toks)) freq.set(t, (freq.get(t) ?? 0) + 1);
  }

  const mentionIndex = (p: Product, i: number): number => {
    const fullName = normalize(p.name);
    const full = text.indexOf(fullName);
    if (full !== -1) return full;

    let best = Infinity;
    for (const t of tokensByProduct[i]) {
      if (freq.get(t) !== 1) continue; // only anchor on tokens unique to this product
      const at = text.indexOf(t);
      if (at !== -1 && at < best) best = at;
    }
    return best;
  };

  return products
    .map((p, i) => ({ p, i, idx: mentionIndex(p, i) }))
    .sort((a, b) => a.idx - b.idx || a.i - b.i) // named first (by position); ties keep original order
    .map((x) => x.p);
}
