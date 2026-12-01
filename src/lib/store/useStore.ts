// Client state for the shopping assistant: session, chat messages, cart.
// Consumes the /api/chat NDJSON stream. localStorage holds only the session id;
// the cart lives server-side (SessionStore) and is not mirrored here.
"use client";
import { nanoid } from "nanoid";
import { create } from "zustand";
import { trace } from "@/lib/debug";
import type { CartItem, Product } from "@/lib/types";

const SESSION_KEY = "omaha_session_id";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  products?: Product[];
  /** id → why it was surfaced ("personalized" | "marketing" | "match" | "popular"). */
  productReasons?: Record<string, string>;
  suggestions?: string[];
  isError?: boolean;
}

interface CartSnapshot {
  items: CartItem[];
  count: number;
  total: number;
}

interface StoreState {
  sessionId: string | null;
  messages: ChatMessage[];
  cart: CartItem[];
  cartCount: number;
  cartTotal: number;
  isStreaming: boolean;
  cartOpen: boolean;
  /** Path the agent asked to navigate to; ChatInterface performs the routing. */
  pendingNav: string | null;

  init: () => Promise<void>;
  send: (text: string) => Promise<void>;
  addToCart: (product: Product, quantity?: number) => Promise<void>;
  removeFromCart: (productId: string) => Promise<void>;
  setCart: (snap: CartSnapshot) => void;
  setCartOpen: (open: boolean) => void;
  clearPendingNav: () => void;
}

const WELCOME: ChatMessage = {
  id: "welcome",
  role: "assistant",
  content:
    "Hi! I'm your Omaha Steaks shopping assistant. Tell me what you're cooking up — a backyard BBQ, a romantic dinner, a holiday feast — and I'll find the perfect cuts. 🔥",
  suggestions: [
    "I'm planning a BBQ for 10 people",
    "Something special for a romantic dinner",
    "Best gifts for a steak lover",
  ],
};

export const useStore = create<StoreState>((set, get) => ({
  sessionId: null,
  messages: [WELCOME],
  cart: [],
  cartCount: 0,
  cartTotal: 0,
  isStreaming: false,
  cartOpen: false,
  pendingNav: null,

  async init() {
    if (get().sessionId) return;
    const stored = typeof window !== "undefined" ? window.localStorage.getItem(SESSION_KEY) : null;
    try {
      const url = stored ? `/api/session?sessionId=${encodeURIComponent(stored)}` : "/api/session";
      const res = await fetch(url, { method: stored ? "GET" : "POST" });
      const data = await res.json();
      if (typeof window !== "undefined") window.localStorage.setItem(SESSION_KEY, data.sessionId);
      set({ sessionId: data.sessionId });
      if (data.cart) get().setCart(data.cart);
    } catch {
      // Offline / API down — keep a local-only session id so the UI still works.
      const fallback = stored ?? nanoid();
      if (typeof window !== "undefined") window.localStorage.setItem(SESSION_KEY, fallback);
      set({ sessionId: fallback });
    }
  },

  async send(text) {
    const trimmed = text.trim();
    if (!trimmed || get().isStreaming) return;
    if (!get().sessionId) await get().init();

    const userMsg: ChatMessage = { id: nanoid(), role: "user", content: trimmed };
    const assistantId = nanoid();
    const history = get()
      .messages.filter((m) => m.id !== "welcome" && m.content.trim().length > 0)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    trace("store", "1. send() → POST /api/chat", { query: trimmed, sessionId: get().sessionId, historyTurns: history.length });

    set((s) => ({
      messages: [...s.messages, userMsg, { id: assistantId, role: "assistant", content: "" }],
      isStreaming: true,
    }));

    const patchAssistant = (patch: Partial<ChatMessage>) =>
      set((s) => ({
        messages: s.messages.map((m) => (m.id === assistantId ? { ...m, ...patch } : m)),
      }));

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed, sessionId: get().sessionId, history }),
      });
      if (!res.body) throw new Error("No response stream");

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let firstText = true;
      trace("store", "8. stream opened ← /api/chat");

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const evt = JSON.parse(line);
          switch (evt.type) {
            case "start":
              trace("store", "9. event:start", { sessionId: evt.sessionId });
              if (evt.sessionId && evt.sessionId !== get().sessionId) {
                set({ sessionId: evt.sessionId });
                if (typeof window !== "undefined") window.localStorage.setItem(SESSION_KEY, evt.sessionId);
              }
              break;
            case "text": {
              if (firstText) {
                trace("store", "10. first text delta arriving");
                firstText = false;
              }
              // `reset` = this delta starts a new segment (e.g. the final answer
              // superseding a pre-tool preamble) → replace rather than append.
              const prev = evt.reset ? "" : (get().messages.find((m) => m.id === assistantId)?.content ?? "");
              patchAssistant({ content: prev + evt.delta });
              break;
            }
            case "meta":
              trace("store", "11. event:meta", {
                products: evt.products?.length ?? 0,
                productNames: (evt.products ?? []).map((p: Product) => p.name),
                action: evt.action?.type ?? null,
                cartCount: evt.cart?.count,
                suggestions: evt.suggestions?.length ?? 0,
              });
              patchAssistant({ products: evt.products, productReasons: evt.reasons, suggestions: evt.suggestions });
              if (evt.cart) get().setCart(evt.cart);
              if (evt.action && (evt.action.type === "navigate" || evt.action.type === "checkout")) {
                set({ pendingNav: evt.action.payload?.path ?? null });
              }
              break;
            case "error":
              trace("store", "event:error", { message: evt.message });
              patchAssistant({ content: evt.message, isError: true });
              break;
            case "done":
              trace("store", "12. event:done — stream complete");
              break;
          }
        }
      }
    } catch {
      patchAssistant({
        content: "Sorry — I couldn't reach the assistant. Please check your connection and try again.",
        isError: true,
      });
    } finally {
      set({ isStreaming: false });
    }
  },

  async addToCart(product, quantity = 1) {
    if (!get().sessionId) await get().init();
    const sessionId = get().sessionId;
    if (!sessionId) return;
    // Optimistic open so the user sees the cart react.
    set({ cartOpen: true });
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, productId: product.id, quantity, op: "add" }),
      });
      const data = await res.json();
      if (data.cart) get().setCart(data.cart);
    } catch {
      /* ignore — cart is best-effort in the POC */
    }
  },

  async removeFromCart(productId) {
    const sessionId = get().sessionId;
    if (!sessionId) return;
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId, productId, op: "remove" }),
      });
      const data = await res.json();
      if (data.cart) get().setCart(data.cart);
    } catch {
      /* ignore */
    }
  },

  setCart(snap) {
    set({ cart: snap.items ?? [], cartCount: snap.count ?? 0, cartTotal: snap.total ?? 0 });
  },

  setCartOpen(open) {
    set({ cartOpen: open });
  },

  clearPendingNav() {
    set({ pendingNav: null });
  },
}));
