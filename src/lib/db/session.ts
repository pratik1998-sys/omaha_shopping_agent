// SessionStore interface + in-memory implementation (cart, search history,
// preferences) keyed by sessionId.
//
// SCALABILITY: callers depend only on the SessionStore interface. Production
// swaps the exported `sessionStore` for a Redis/Postgres-backed impl — no caller
// changes. In-memory state is per server instance: it is lost on restart or cold
// start and is not shared across serverless instances. The browser keeps only the
// session id in localStorage — the cart and search history are NOT mirrored
// client-side, so they come back empty after a reset.
import { nanoid } from "nanoid";
import type { CartItem, Product, SearchQuery, UserPreferences, UserSession } from "../types";
import { getProductsByIds } from "./products";

const MAX_HISTORY = 10;

export interface SessionStore {
  create(): UserSession;
  get(sessionId: string): UserSession | undefined;
  getOrCreate(sessionId?: string): UserSession;
  addToCart(sessionId: string, product: Product, quantity?: number): UserSession;
  removeFromCart(sessionId: string, productId: string, quantity?: number): UserSession;
  getCart(sessionId: string): CartItem[];
  recordSearch(sessionId: string, entry: Omit<SearchQuery, "timestamp">): void;
  /** Distinct product categories from recent search history, most-recent first. */
  getRecentCategories(sessionId: string): string[];
  updatePreferences(sessionId: string, prefs: Partial<UserPreferences>): UserSession;
}

function defaultPreferences(): UserPreferences {
  return { favoriteCategories: [], priceRange: { min: 0, max: Number.POSITIVE_INFINITY }, dietaryRestrictions: [] };
}

class InMemorySessionStore implements SessionStore {
  private readonly sessions = new Map<string, UserSession>();

  create(): UserSession {
    const now = Date.now();
    const session: UserSession = {
      sessionId: nanoid(),
      cart: [],
      searchHistory: [],
      preferences: defaultPreferences(),
      lastActivity: now,
      createdAt: now,
    };
    this.sessions.set(session.sessionId, session);
    return session;
  }

  get(sessionId: string): UserSession | undefined {
    return this.sessions.get(sessionId);
  }

  getOrCreate(sessionId?: string): UserSession {
    if (sessionId) {
      const existing = this.sessions.get(sessionId);
      if (existing) {
        existing.lastActivity = Date.now();
        return existing;
      }
      // Honor a client-supplied id (e.g. from localStorage). This re-binds the cart
      // only while this server instance still holds the session; after a restart or
      // on another instance the id simply gets a fresh, empty session.
      const now = Date.now();
      const session: UserSession = {
        sessionId,
        cart: [],
        searchHistory: [],
        preferences: defaultPreferences(),
        lastActivity: now,
        createdAt: now,
      };
      this.sessions.set(sessionId, session);
      return session;
    }
    return this.create();
  }

  addToCart(sessionId: string, product: Product, quantity = 1): UserSession {
    const s = this.getOrCreate(sessionId);
    const existing = s.cart.find((i) => i.product.id === product.id);
    if (existing) existing.quantity += quantity;
    else s.cart.push({ product, quantity, addedAt: Date.now() });
    s.lastActivity = Date.now();
    return s;
  }

  removeFromCart(sessionId: string, productId: string, quantity?: number): UserSession {
    const s = this.getOrCreate(sessionId);
    const idx = s.cart.findIndex((i) => i.product.id === productId);
    if (idx >= 0) {
      if (quantity === undefined || s.cart[idx].quantity <= quantity) s.cart.splice(idx, 1);
      else s.cart[idx].quantity -= quantity;
    }
    s.lastActivity = Date.now();
    return s;
  }

  getCart(sessionId: string): CartItem[] {
    return this.get(sessionId)?.cart ?? [];
  }

  recordSearch(sessionId: string, entry: Omit<SearchQuery, "timestamp">): void {
    const s = this.getOrCreate(sessionId);
    s.searchHistory.push({ ...entry, timestamp: Date.now() });
    if (s.searchHistory.length > MAX_HISTORY) {
      s.searchHistory.splice(0, s.searchHistory.length - MAX_HISTORY);
    }
    s.lastActivity = Date.now();
  }

  getRecentCategories(sessionId: string): string[] {
    const s = this.get(sessionId);
    if (!s) return [];
    // Derive from the categories of products shown for recent searches,
    // most-recent-first, de-duplicated. Drives personalization boosting.
    const seen = new Set<string>();
    const out: string[] = [];
    for (let i = s.searchHistory.length - 1; i >= 0; i--) {
      for (const product of getProductsByIds(s.searchHistory[i].resultsShown)) {
        if (!seen.has(product.category)) {
          seen.add(product.category);
          out.push(product.category);
        }
      }
    }
    return out;
  }

  updatePreferences(sessionId: string, prefs: Partial<UserPreferences>): UserSession {
    const s = this.getOrCreate(sessionId);
    s.preferences = { ...s.preferences, ...prefs };
    s.lastActivity = Date.now();
    return s;
  }
}

/** Process-wide singleton. Swap this line to change session backends. */
export const sessionStore: SessionStore = new InMemorySessionStore();
