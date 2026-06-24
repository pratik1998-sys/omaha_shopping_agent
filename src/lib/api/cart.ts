// Shared cart serialization used by /api/cart, /api/session, and /api/chat.
import { sessionStore } from "../db/session";
import type { CartItem } from "../types";

export interface CartSnapshot {
  items: CartItem[];
  count: number;
  total: number;
}

export function cartSnapshot(sessionId: string): CartSnapshot {
  const items = sessionStore.getCart(sessionId);
  const count = items.reduce((n, i) => n + i.quantity, 0);
  const total = Number(items.reduce((s, i) => s + i.product.price * i.quantity, 0).toFixed(2));
  return { items, count, total };
}
