// Core domain types for the Omaha Steaks Shopping Agent POC.
// Shared by the data layer, agent, API routes, and frontend.

export interface NutritionalInfo {
  /** Per-serving values. */
  calories: number;
  protein: number; // grams
  fat: number; // grams
  carbs?: number; // grams
  sodium?: number; // milligrams
}

export interface Product {
  id: string;
  name: string;
  /** Category id slug (matches Category.id), e.g. "beef", "seafood". */
  category: string;
  /** Free-text display subcategory, e.g. "Steaks", "Combos". */
  subcategory: string;
  description: string;
  longDescription: string;
  price: number;
  /** Set when the item is discounted; renders as a strikethrough was-price. */
  originalPrice?: number;
  imageUrl: string;
  images: string[];
  tags: string[];
  /**
   * Occasion / intent phrases ("romantic dinner", "bbq party", "weeknight").
   * Included in the embedding text so semantic search matches user intent.
   */
  useCases: string[];
  /**
   * Base product name shared by all pack-size / grade variants (e.g. every
   * "Wagyu Ribeye 4-Pack" and "Choice Ribeye 2-Pack" share family "Ribeye").
   * Used to diversify search results so one variant family can't flood the grid.
   * Optional: absent on curated products, where it is derived from the name.
   */
  family?: string;
  nutritionalInfo?: NutritionalInfo;
  cookingInstructions?: string;
  inStock: boolean;
  rating: number; // 0-5
  reviewsCount: number;
  isMarketingFeatured: boolean;
  isBestseller: boolean;
  isNewArrival: boolean;
  weight?: string;
  servings?: number;
}

export interface Category {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  subcategories: string[];
}

export interface CartItem {
  product: Product;
  quantity: number;
  addedAt: number;
}

export interface UserPreferences {
  favoriteCategories: string[];
  priceRange: { min: number; max: number };
  dietaryRestrictions: string[];
}

export interface SearchQuery {
  query: string;
  timestamp: number;
  resultsShown: string[];
  resultsClicked: string[];
  addedToCart: string[];
}

export interface UserSession {
  sessionId: string;
  cart: CartItem[];
  searchHistory: SearchQuery[];
  preferences: UserPreferences;
  lastActivity: number;
  createdAt: number;
}

export interface AgentAction {
  type: "navigate" | "add_to_cart" | "checkout";
  payload: Record<string, unknown>;
}

export interface AgentMessage {
  role: "user" | "assistant" | "system";
  content: string;
  products?: Product[];
  action?: AgentAction;
  timestamp: number;
}
