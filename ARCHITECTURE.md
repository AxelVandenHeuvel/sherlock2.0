# Sherlock Fact Checker - Architecture Documentation

## Overview

Sherlock is a Chrome Extension for automated fact-checking that uses AI to verify claims selected from any webpage. It leverages Supabase for backend services, LangChain for AI orchestration, and pgvector for semantic caching.

## Architecture Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              Chrome Extension                                │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐    ┌──────────────┐    ┌──────────────────────────────┐  │
│  │   Content    │    │  Background  │    │         Side Panel           │  │
│  │   Script     │◄──►│   Script     │◄──►│         (React UI)           │  │
│  │              │    │              │    │                              │  │
│  │ - Text       │    │ - Context    │    │ - Auth UI                    │  │
│  │   selection  │    │   menu       │    │ - Claim input                │  │
│  │ - Message    │    │ - Message    │    │ - Results display            │  │
│  │   handling   │    │   routing    │    │ - History                    │  │
│  └──────────────┘    └──────────────┘    └──────────────────────────────┘  │
│                              │                          │                    │
│                              │ chrome.runtime           │ Supabase Client   │
│                              │ messages                 │                    │
└──────────────────────────────┼──────────────────────────┼────────────────────┘
                               │                          │
                               ▼                          ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                              Supabase Backend                                │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌──────────────┐    ┌──────────────────────────────────────────────────┐  │
│  │   Supabase   │    │              Edge Function: verify-claim          │  │
│  │     Auth     │    │  ┌────────────────────────────────────────────┐  │  │
│  │              │    │  │            Intelligence Pipeline            │  │  │
│  │ - JWT tokens │    │  │                                            │  │  │
│  │ - Session    │    │  │  1. Generate claim embedding               │  │  │
│  │   management │    │  │     └─► OpenAI text-embedding-3-small     │  │  │
│  └──────────────┘    │  │                                            │  │  │
│                      │  │  2. Check semantic cache                   │  │  │
│  ┌──────────────┐    │  │     └─► pgvector similarity search        │  │  │
│  │   Postgres   │    │  │                                            │  │  │
│  │   Database   │    │  │  3. Search for evidence (if cache miss)   │  │  │
│  │              │◄───│  │     └─► Tavily API (advanced search)      │  │  │
│  │ - fact_checks│    │  │                                            │  │  │
│  │ - pgvector   │    │  │  4. Analyze with LLM                       │  │  │
│  │ - RLS        │    │  │     └─► GPT-4o (Cognitive Verifier)       │  │  │
│  └──────────────┘    │  │                                            │  │  │
│                      │  │  5. Store result for caching               │  │  │
│                      │  └────────────────────────────────────────────┘  │  │
│                      └──────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
                               │                          │
                               ▼                          ▼
┌──────────────────────────────┐    ┌─────────────────────────────────────────┐
│         OpenAI API           │    │              Tavily API                  │
│                              │    │                                         │
│ - GPT-4o (reasoning)         │    │ - Advanced web search                   │
│ - text-embedding-3-small     │    │ - LLM-optimized results                 │
│   (embeddings)               │    │ - Source verification                   │
└──────────────────────────────┘    └─────────────────────────────────────────┘
```

## Component Details

### 1. Chrome Extension (Frontend)

#### Content Script (`entrypoints/content.ts`)
- Runs on all pages (`<all_urls>`)
- Listens for text selection requests from side panel
- Provides selected text and current page URL

#### Background Script (`entrypoints/background.ts`)
- Creates context menu item "Fact-check with Sherlock"
- Handles context menu clicks to open side panel
- Routes messages between content script and side panel
- Configures side panel behavior

#### Side Panel (`entrypoints/sidepanel/`)
- **SidePanel.tsx**: Main React component
  - Authentication UI (sign in/up/out)
  - Claim input textarea
  - Results display with status badges
  - Source citations
  - History of recent checks

### 2. Supabase Backend

#### Authentication
- Email/password authentication
- JWT tokens stored in `chrome.storage.local`
- Session persistence across browser restarts

#### Database Schema (`fact_checks` table)
```sql
- id: UUID (primary key)
- created_at: TIMESTAMPTZ
- updated_at: TIMESTAMPTZ
- user_id: UUID (references auth.users)
- claim: TEXT
- claim_embedding: vector(1536)  -- pgvector
- status: verification_status enum
- summary: TEXT
- sources: JSONB
- source_url: TEXT
- processing_time_ms: INTEGER
- model_used: TEXT
- cached: BOOLEAN
```

#### Row Level Security (RLS)
- Anyone can read fact checks (public cache)
- Only authenticated users can insert
- Users can only update their own records

#### Vector Similarity Function
```sql
match_fact_checks(
  query_embedding vector(1536),
  match_threshold FLOAT,
  match_count INT
)
```
Returns semantically similar fact checks using cosine distance.

### 3. Edge Function: verify-claim

#### Flow
1. **Authentication**: Validate JWT token
2. **Input Validation**: Check claim length (10-1000 chars)
3. **Embedding Generation**: Create vector embedding of claim
4. **Semantic Cache Check**: Search for similar verified claims (threshold: 0.92)
5. **Evidence Search**: Query Tavily API if cache miss
6. **AI Analysis**: GPT-4o with Cognitive Verifier prompt
7. **Result Storage**: Save to database for future caching
8. **Response**: Return structured verdict

#### Cognitive Verifier System
The GPT-4o prompt implements a rigorous fact-checking methodology:
- Claim decomposition
- Evidence extraction
- Source evaluation
- Logical analysis
- Verdict determination

#### Verdict Categories
- **true**: Factually accurate, well-supported
- **false**: Factually incorrect, contradicted
- **misleading**: Contains truth but deceptive/out-of-context
- **unverifiable**: Insufficient evidence

## Data Flow

### Fact Check Request Flow
```
User selects text → Right-click → "Fact-check with Sherlock"
    │
    ▼
Context menu handler opens Side Panel
    │
    ▼
Side Panel receives claim via chrome.runtime.sendMessage
    │
    ▼
SidePanel.tsx sends POST to /functions/v1/verify-claim
    │
    ▼
Edge Function:
    ├── Generate embedding
    ├── Check cache → [HIT] → Return cached result
    │              └── [MISS] ──┐
    │                           ▼
    │                    Tavily search
    │                           │
    │                           ▼
    │                    GPT-4o analysis
    │                           │
    │                           ▼
    │                    Store in DB
    │                           │
    └───────────────────────────┘
                    │
                    ▼
            Return result to Side Panel
                    │
                    ▼
            Display verdict + sources
```

## Security Architecture

### API Key Protection
- `OPENAI_API_KEY` and `TAVILY_API_KEY` stored as Supabase Secrets
- Never exposed to client code
- Edge Function acts as secure proxy

### Authentication
- Supabase Auth handles user management
- JWT tokens validated on every API call
- Tokens stored in `chrome.storage.local` (extension-only access)

### Row Level Security
- Database-level access control
- Prevents unauthorized data access
- Enforces user isolation for updates

## Performance Optimizations

### Semantic Caching
- Vector embeddings enable similarity-based caching
- 0.92 cosine similarity threshold catches near-exact matches
- Reduces API costs and latency for repeated/similar claims

### HNSW Index
- Efficient approximate nearest neighbor search
- Configured with m=16, ef_construction=64
- Scales to millions of fact checks

## File Structure

```
sherlock2.0/
├── entrypoints/
│   ├── background.ts          # Service worker
│   ├── content.ts             # Content script
│   └── sidepanel/
│       ├── index.html         # Side panel HTML
│       ├── main.tsx           # React entry point
│       ├── SidePanel.tsx      # Main UI component
│       └── styles.css         # Styling
├── lib/
│   ├── supabase.ts            # Supabase client config
│   ├── database.types.ts      # TypeScript types for DB
│   └── types.ts               # Shared types
├── public/
│   └── icon-*.png             # Extension icons
├── supabase/
│   └── functions/
│       └── verify-claim/
│           └── index.ts       # Edge Function
├── wxt.config.ts              # WXT configuration
├── tsconfig.json              # TypeScript config
├── package.json               # Dependencies
└── .env.example               # Environment template
```

## Deployment

### Extension
1. Run `npm run build` to create production build
2. Load `.output/chrome-mv3` in Chrome extensions
3. Or run `npm run zip` to create distributable

### Edge Function
```bash
# Set secrets first
supabase secrets set OPENAI_API_KEY=sk-...
supabase secrets set TAVILY_API_KEY=tvly-...

# Deploy function
supabase functions deploy verify-claim
```

## Environment Variables

### Client-side (.env)
```
VITE_SUPABASE_URL=https://xxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...
```

### Server-side (Supabase Secrets)
```
OPENAI_API_KEY=sk-...
TAVILY_API_KEY=tvly-...
```

## Limitations & Out of Scope

1. **Real-time updates**: No WebSocket support for live fact-check updates
2. **Offline mode**: Requires internet connectivity
3. **Image/video verification**: Text claims only
4. **Multi-language**: English-optimized (can work with other languages but less reliably)
5. **Rate limiting**: No built-in rate limiting (relies on Supabase defaults)

## Future Enhancements

- [ ] Batch claim processing
- [ ] Credibility scoring for sources
- [ ] Browser notification for completed checks
- [ ] Export fact-check reports
- [ ] Admin dashboard for cache management
