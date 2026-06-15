# Omaha Steaks Shopping Agent - POC Architecture Design

## Executive Summary

This document outlines the solution architecture for an AI-powered shopping agent POC for Omaha Steaks. The solution uses a hybrid approach combining RAG (Retrieval Augmented Generation) for intelligent product discovery with function calling for actionable e-commerce operations, delivering an impressive demo while maintaining rapid development speed.

## Solution Architecture Overview

```mermaid
graph TB
    subgraph "Frontend Layer"
        UI[React/Next.js UI]
        Chat[Chat Interface]
        ProductGrid[Product Display Grid]
        Cart[Shopping Cart]
    end
    
    subgraph "Backend Layer"
        API[Next.js API Routes]
        AgentOrch[Agent Orchestrator]
        FunctionRouter[Function Router]
    end
    
    subgraph "AI Layer"
        LLM[OpenAI GPT-4/Claude]
        Embeddings[OpenAI Embeddings]
        VectorDB[Pinecone/Chroma Vector DB]
    end
    
    subgraph "Data Layer"
        ProductDB[Mock Product Catalog]
        SessionStore[Session Storage]
        SearchHistory[Search History Store]
    end
    
    UI --> Chat
    UI --> ProductGrid
    UI --> Cart
    Chat --> API
    ProductGrid --> API
    Cart --> API
    
    API --> AgentOrch
    AgentOrch --> LLM
    AgentOrch --> FunctionRouter
    
    FunctionRouter --> ProductDB
    FunctionRouter --> SessionStore
    FunctionRouter --> SearchHistory
    
    LLM --> Embeddings
    Embeddings --> VectorDB
    VectorDB --> ProductDB
```

## Technology Stack

### Frontend
- **Framework**: Next.js 14 (App Router)
- **UI Library**: React 18
- **Styling**: Tailwind CSS + shadcn/ui components
- **State Management**: Zustand (lightweight, perfect for POC)
- **Chat UI**: Custom chat component with streaming support

### Backend
- **Runtime**: Node.js 20+
- **Framework**: Next.js API Routes (serverless functions)
- **AI Integration**: OpenAI SDK / Anthropic SDK
- **Vector Database**: Pinecone (managed) or ChromaDB (embedded)
- **Session Management**: Redis (Upstash) or in-memory for POC

### AI/ML Components
- **LLM**: OpenAI GPT-4-turbo or Claude 3.5 Sonnet
- **Embeddings**: OpenAI text-embedding-3-small
- **Agent Framework**: LangChain.js or custom implementation
- **Function Calling**: Native OpenAI/Claude function calling

### Deployment
- **Hosting**: Vercel (frontend + API routes)
- **Vector DB**: Pinecone cloud or Supabase with pgvector
- **Session Store**: Upstash Redis (serverless)
- **Monitoring**: Vercel Analytics + OpenAI usage tracking

## Core Components

### 1. AI Shopping Agent

**Architecture Pattern**: Hybrid RAG + Function Calling

**Capabilities**:
- Natural language understanding of shopping queries
- Semantic product search using vector embeddings
- Context-aware product recommendations
- Action execution (add to cart, navigate, checkout)
- Personalization based on search history
- Marketing product injection

**Implementation Approach**:

```typescript
// Agent Flow
User Query → Intent Classification → Function Selection → Execution → Response Generation

// Available Functions
- searchProducts(query, filters)
- getProductDetails(productId)
- addToCart(productId, quantity)
- navigateToProduct(productId)
- navigateToCategory(categoryId)
- navigateToCheckout()
- getSearchHistory(userId)
- getMarketingProducts(context)
```

### 2. Vector Search System

**Purpose**: Enable semantic product discovery beyond keyword matching

**Components**:
- Product embeddings generated from product descriptions, categories, tags
- User query embeddings for similarity search
- Hybrid search combining vector similarity + metadata filters

**Example**:
```
User: "I need something for a romantic dinner"
→ Vector search finds: Filet Mignon, Lobster Tails, Surf & Turf packages
→ Not just keyword match, but semantic understanding
```

### 3. Product Catalog Structure

**Mock Data Schema**:

```json
{
  "products": [
    {
      "id": "prod_001",
      "name": "Filet Mignon 8-Pack",
      "category": "Beef",
      "subcategory": "Steaks",
      "description": "Premium hand-cut filet mignon steaks...",
      "price": 129.99,
      "image_url": "/images/filet-mignon.jpg",
      "tags": ["premium", "tender", "special-occasion", "romantic"],
      "nutritional_info": {...},
      "cooking_instructions": "...",
      "in_stock": true,
      "rating": 4.8,
      "reviews_count": 1247,
      "is_marketing_featured": false
    }
  ],
  "categories": [...],
  "marketing_products": [...]
}
```

### 4. Session & Personalization

**Features**:
- Session-based cart management
- Search history tracking (last 10 queries)
- Preference learning (categories, price ranges)
- Marketing product rotation based on context

**Storage**:
```typescript
interface UserSession {
  sessionId: string;
  cart: CartItem[];
  searchHistory: SearchQuery[];
  preferences: UserPreferences;
  lastActivity: timestamp;
}
```

## System Flow Diagrams

### User Interaction Flow

```mermaid
sequenceDiagram
    participant User
    participant ChatUI
    participant Agent
    participant VectorDB
    participant ProductDB
    participant Cart

    User->>ChatUI: "Show me steaks for grilling"
    ChatUI->>Agent: Process query
    Agent->>Agent: Classify intent (SEARCH)
    Agent->>VectorDB: Generate embedding & search
    VectorDB->>ProductDB: Retrieve similar products
    ProductDB-->>Agent: Return products
    Agent->>Agent: Inject marketing products
    Agent->>Agent: Generate response
    Agent-->>ChatUI: Products + conversational response
    ChatUI-->>User: Display products in chat + grid
    
    User->>ChatUI: "Add the ribeye to cart"
    ChatUI->>Agent: Process action
    Agent->>Agent: Classify intent (ADD_TO_CART)
    Agent->>ProductDB: Resolve product reference
    Agent->>Cart: Add product
    Cart-->>Agent: Confirmation
    Agent-->>ChatUI: Success message
    ChatUI-->>User: "Added Ribeye 4-Pack to cart"
```

### Agent Decision Flow

```mermaid
flowchart TD
    A[User Query] --> B{Intent Classification}
    B -->|Search| C[Vector Search]
    B -->|Product Info| D[Get Product Details]
    B -->|Add to Cart| E[Cart Operation]
    B -->|Navigate| F[Navigation Action]
    B -->|General Chat| G[Conversational Response]
    
    C --> H[Retrieve Products]
    H --> I[Apply Filters]
    I --> J[Inject Marketing]
    J --> K[Rank Results]
    K --> L[Generate Response]
    
    D --> M[Fetch Product Data]
    M --> L
    
    E --> N[Validate Product]
    N --> O[Update Cart]
    O --> L
    
    F --> P[Generate Navigation URL]
    P --> L
    
    G --> L
    
    L --> Q[Return to User]
```

## Key Features Implementation

### Feature 1: Intelligent Product Search

**Implementation**:
1. User query → Generate embedding
2. Vector similarity search in product catalog
3. Apply filters (price, category, availability)
4. Rank by relevance + popularity
5. Return top 5-10 products

**Example Queries**:
- "Best steaks for a BBQ party" → Returns variety packs, popular cuts
- "Something special for anniversary" → Returns premium items, gift sets
- "Quick weeknight dinner" → Returns easy-to-cook items, smaller portions

### Feature 2: Contextual Add-to-Cart

**Implementation**:
- Agent understands product references ("the ribeye", "that one", "second option")
- Maintains conversation context
- Confirms additions with natural language
- Suggests quantities and related items

**Example**:
```
User: "Show me ribeyes"
Agent: [Shows 3 ribeye options]
User: "Add the middle one"
Agent: "Added Ribeye 4-Pack ($89.99) to your cart. Would you like to add our signature seasoning?"
```

### Feature 3: Smart Navigation

**Implementation**:
- Generate clickable product cards with navigation
- Category page links in responses
- Checkout flow initiation
- Breadcrumb context maintenance

### Feature 4: Search History Personalization

**Implementation**:
```typescript
// Track searches
searchHistory.push({
  query: "ribeye steaks",
  timestamp: Date.now(),
  resultsClicked: ["prod_123"],
  addedToCart: ["prod_123"]
});

// Use for personalization
if (searchHistory.includes("seafood")) {
  // Boost seafood in future searches
  // Suggest surf & turf combinations
}
```

### Feature 5: Marketing Product Integration

**Implementation**:
- Define marketing products (seasonal, promotions, high-margin)
- Inject 1-2 marketing products in search results
- Natural language integration: "You might also like our holiday special..."
- Track conversion rates

**Strategy**:
```typescript
function injectMarketingProducts(searchResults, context) {
  const marketingPool = getMarketingProducts(context.season, context.category);
  const relevant = marketingPool.filter(p => 
    p.category === context.category || p.tags.includes(context.intent)
  );
  
  // Insert at position 3 or 4
  searchResults.splice(3, 0, relevant[0]);
  return searchResults;
}
```

## Data Model

### Product Catalog (Mock Data)

**Categories**:
- Beef (Steaks, Roasts, Ground Beef)
- Pork (Chops, Ribs, Tenderloin)
- Seafood (Lobster, Salmon, Shrimp)
- Poultry (Chicken, Turkey)
- Sides & Appetizers
- Gift Packages
- Seasonal Specials

**Sample Products** (50-100 items for POC):
- Premium steaks (Filet Mignon, Ribeye, NY Strip, T-Bone)
- Seafood items (Lobster Tails, King Crab, Salmon)
- Combo packages (Surf & Turf, Grill Master, Family Pack)
- Sides (Potatoes, Vegetables, Desserts)
- Gift sets (Corporate, Holiday, Anniversary)

### Vector Embeddings

**Embedding Strategy**:
```typescript
// Combine multiple fields for rich embeddings
const productText = `
  ${product.name}
  ${product.category} ${product.subcategory}
  ${product.description}
  ${product.tags.join(' ')}
  ${product.use_cases.join(' ')}
`;

const embedding = await openai.embeddings.create({
  model: "text-embedding-3-small",
  input: productText
});
```

## API Design

### Endpoints

```typescript
// Chat endpoint
POST /api/chat
Body: {
  message: string;
  sessionId: string;
  conversationHistory?: Message[];
}
Response: {
  response: string;
  products?: Product[];
  action?: Action;
  suggestions?: string[];
}

// Product search
GET /api/products/search?q=query&category=beef&limit=10

// Cart operations
POST /api/cart/add
POST /api/cart/remove
GET /api/cart/:sessionId

// Session management
GET /api/session/:sessionId
POST /api/session/create
```

## Agent Function Definitions

```typescript
const functions = [
  {
    name: "search_products",
    description: "Search for products based on user query using semantic search",
    parameters: {
      query: "string - user search query",
      category: "string - optional category filter",
      priceRange: "object - optional min/max price",
      limit: "number - max results (default 10)"
    }
  },
  {
    name: "add_to_cart",
    description: "Add a product to the user's shopping cart",
    parameters: {
      productId: "string - product identifier",
      quantity: "number - quantity to add (default 1)"
    }
  },
  {
    name: "get_product_details",
    description: "Get detailed information about a specific product",
    parameters: {
      productId: "string - product identifier"
    }
  },
  {
    name: "navigate_to_product",
    description: "Generate URL to navigate to product page",
    parameters: {
      productId: "string - product identifier"
    }
  },
  {
    name: "navigate_to_category",
    description: "Generate URL to navigate to category page",
    parameters: {
      categoryId: "string - category identifier"
    }
  },
  {
    name: "navigate_to_checkout",
    description: "Initiate checkout process",
    parameters: {}
  },
  {
    name: "get_search_history",
    description: "Retrieve user's recent search history for personalization",
    parameters: {
      sessionId: "string - user session identifier"
    }
  },
  {
    name: "get_marketing_recommendations",
    description: "Get marketing/promotional products relevant to context",
    parameters: {
      context: "string - current search context or category"
    }
  }
];
```

## UI/UX Design

### Chat Interface

**Layout**:
```
┌─────────────────────────────────────────┐
│  Omaha Steaks Shopping Assistant        │
├─────────────────────────────────────────┤
│                                         │
│  [User Message]                         │
│                                         │
│  [Agent Response]                       │
│  ┌───────┐ ┌───────┐ ┌───────┐        │
│  │Product│ │Product│ │Product│        │
│  │ Card  │ │ Card  │ │ Card  │        │
│  └───────┘ └───────┘ └───────┘        │
│                                         │
│  [User Message]                         │
│                                         │
├─────────────────────────────────────────┤
│  Type your message...            [Send] │
└─────────────────────────────────────────┘
```

**Features**:
- Streaming responses for natural feel
- Product cards embedded in chat
- Quick action buttons (Add to Cart, View Details)
- Suggested follow-up questions
- Cart summary in sidebar
- Search history dropdown

### Product Card Design

```
┌─────────────────────┐
│   [Product Image]   │
├─────────────────────┤
│ Product Name        │
│ ★★★★☆ (4.5) 234    │
│ $XX.XX              │
│ [Add to Cart] [View]│
└─────────────────────┘
```

## Implementation Phases

### Phase 1: Foundation (Week 1)
- Set up Next.js project structure
- Design and implement mock product catalog
- Set up vector database and generate embeddings
- Create basic API routes

### Phase 2: AI Agent (Week 1-2)
- Implement agent orchestrator
- Integrate OpenAI/Claude API
- Implement function calling system
- Test agent responses and actions

### Phase 3: Frontend (Week 2)
- Build chat interface
- Create product display components
- Implement cart functionality
- Add navigation handling

### Phase 4: Personalization (Week 2-3)
- Implement search history tracking
- Add personalization logic
- Integrate marketing product recommendations
- Test recommendation quality

### Phase 5: Polish & Deploy (Week 3)
- UI/UX refinements
- Performance optimization
- Deploy to Vercel
- Prepare demo script and presentation

## Deployment Strategy

### Vercel Deployment

**Configuration**:
```json
{
  "framework": "nextjs",
  "buildCommand": "npm run build",
  "outputDirectory": ".next",
  "env": {
    "OPENAI_API_KEY": "@openai-key",
    "PINECONE_API_KEY": "@pinecone-key",
    "UPSTASH_REDIS_URL": "@redis-url"
  }
}
```

**Environment Variables**:
- `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`
- `PINECONE_API_KEY` + `PINECONE_ENVIRONMENT`
- `UPSTASH_REDIS_URL` (for session management)
- `NEXT_PUBLIC_APP_URL` (for navigation)

### Performance Considerations

**Optimization Strategies**:
1. **Caching**: Cache product embeddings, frequent searches
2. **Streaming**: Stream LLM responses for better UX
3. **Lazy Loading**: Load product images on demand
4. **Edge Functions**: Use Vercel Edge for low latency
5. **Rate Limiting**: Implement per-session rate limits

## Demo Script for Client Presentation

### Demo Scenario 1: Product Discovery
```
User: "I'm planning a BBQ for 10 people this weekend"
Agent: "Great! For a BBQ serving 10 people, I'd recommend our Grill Master Collection. 
        Here are some perfect options:"
        [Shows: BBQ Variety Pack, Ribeye 10-Pack, Burger & Hot Dog Combo]
User: "Tell me more about the variety pack"
Agent: [Provides details, cooking tips, reviews]
User: "Add it to my cart"
Agent: "Added Grill Master Collection to your cart! Would you like some sides?"
```

### Demo Scenario 2: Personalized Recommendations
```
User: "Show me steaks" (after previous seafood searches)
Agent: "Here are our premium steaks. Since you've been looking at seafood, 
        you might love our Surf & Turf packages that combine both!"
        [Shows: Steaks + Surf & Turf combo highlighted]
```

### Demo Scenario 3: Navigation & Checkout
```
User: "Take me to the ribeye page"
Agent: [Generates navigation] "Opening the Ribeye Steak page for you..."
User: "I'm ready to checkout"
Agent: "Great! You have 2 items in your cart ($218.98). 
        Taking you to checkout now..."
```

## Success Metrics for POC

### Technical Metrics
- Response time < 2 seconds for searches
- Agent accuracy > 90% for intent classification
- Function call success rate > 95%
- Zero critical errors during demo

### Business Metrics
- Client satisfaction with conversational quality
- Relevance of product recommendations
- Ease of cart operations
- Marketing product visibility

## Risk Mitigation

### Potential Risks & Solutions

1. **LLM Hallucinations**
   - Solution: Strict function calling, validate all product references
   - Fallback: "I couldn't find that product, here are similar options..."

2. **Slow Response Times**
   - Solution: Implement streaming, show loading states
   - Optimization: Cache embeddings, use faster models for simple queries

3. **Poor Product Matches**
   - Solution: Hybrid search (vector + keyword), tune similarity thresholds
   - Fallback: Show popular products if no good matches

4. **Session Management Issues**
   - Solution: Use reliable session store (Upstash Redis)
   - Fallback: Local storage backup for cart data

## Cost Estimation (Monthly for POC)

- **OpenAI API**: ~$50-100 (GPT-4-turbo + embeddings)
- **Pinecone**: $70 (Starter plan) or $0 (ChromaDB embedded)
- **Vercel**: $0 (Hobby) or $20 (Pro)
- **Upstash Redis**: $0 (Free tier sufficient for POC)

**Total**: $50-190/month depending on choices

## Next Steps After POC Approval

1. **Integration with Real Systems**
   - Connect to actual Omaha Steaks product API
   - Integrate with real cart/checkout system
   - Implement authentication

2. **Enhanced Features**
   - Multi-turn conversation memory
   - Image-based product search
   - Voice interface
   - Recipe suggestions based on products

3. **Analytics & Optimization**
   - Track conversion rates
   - A/B test different agent personalities
   - Optimize product ranking algorithms
   - Monitor and improve agent accuracy

4. **Scalability**
   - Move to production-grade infrastructure
   - Implement proper monitoring and logging
   - Add security measures (rate limiting, input validation)
   - Set up CI/CD pipeline

## Conclusion

This architecture provides a solid foundation for an impressive POC that demonstrates the value of an AI shopping agent for Omaha Steaks. The hybrid approach balances sophistication with development speed, ensuring you can deliver a working demo quickly while showcasing advanced capabilities that will impress the client.

The modular design allows for easy iteration and enhancement based on client feedback, and the technology choices ensure smooth scaling from POC to production if approved.