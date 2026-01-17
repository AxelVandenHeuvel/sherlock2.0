# Sherlock - AI Fact Checker

A production-grade Chrome Extension for automated fact-checking using AI. Select any claim on a webpage, right-click, and get instant verification powered by GPT-4o and Tavily.

## Features

- **Side Panel UI**: Persistent fact-checking interface that stays open while browsing
- **Context Menu Integration**: Right-click any selected text to fact-check
- **Semantic Caching**: Uses pgvector embeddings to cache similar claims and reduce API costs
- **Structured Verdicts**: Clear true/false/misleading/unverifiable ratings with sources
- **Secure Architecture**: API keys never exposed to client code

## Tech Stack

- **Frontend**: WXT Framework + React + TypeScript
- **Backend**: Supabase (Auth, Database, Edge Functions)
- **AI**: LangChain.js + GPT-4o + OpenAI Embeddings
- **Search**: Tavily API (LLM-optimized search)
- **Caching**: pgvector for semantic similarity

## Prerequisites

- Node.js 18+
- Supabase project
- OpenAI API key
- Tavily API key

## Quick Start

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

Create a `.env` file:

```bash
cp .env.example .env
```

Edit `.env` with your Supabase credentials:

```
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

### 3. Set Up Supabase Secrets

In your Supabase Dashboard > Edge Functions > Secrets, add:

```
OPENAI_API_KEY=sk-...
TAVILY_API_KEY=tvly-...
```

### 4. Deploy Edge Function

```bash
supabase functions deploy verify-claim
```

### 5. Run Development Server

```bash
npm run dev
```

### 6. Load Extension in Chrome

1. Open `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked"
4. Select `.output/chrome-mv3` folder

## Project Structure

```
├── entrypoints/
│   ├── background.ts          # Context menu & message handling
│   ├── content.ts             # Text selection on pages
│   └── sidepanel/             # React UI
├── lib/
│   ├── supabase.ts            # Supabase client
│   ├── database.types.ts      # TypeScript types
│   └── types.ts               # Shared types
├── supabase/
│   └── functions/
│       └── verify-claim/      # Edge Function
├── public/                    # Extension icons
├── wxt.config.ts              # WXT configuration
└── ARCHITECTURE.md            # Detailed architecture docs
```

## Database Schema

The extension uses a `fact_checks` table with pgvector for semantic caching:

```sql
- id: UUID
- claim: TEXT
- claim_embedding: vector(1536)
- status: 'true' | 'false' | 'misleading' | 'unverifiable'
- summary: TEXT
- sources: JSONB
- cached: BOOLEAN
```

## Usage

1. **Sign in** using the side panel authentication form
2. **Select text** on any webpage containing a claim
3. **Right-click** and choose "Fact-check with Sherlock"
4. **View results** in the side panel with verdict and sources

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Start development server |
| `npm run build` | Build for production |
| `npm run zip` | Create extension zip file |
| `npm run typecheck` | Run TypeScript checks |

## Configuration

### wxt.config.ts

Key permissions:
- `sidePanel` - Side Panel API
- `activeTab` - Access current tab
- `scripting` - Inject content scripts
- `contextMenus` - Right-click menu
- `storage` - Store auth sessions

## Security

- API keys stored as Supabase Secrets (never in client code)
- JWT authentication for all API calls
- Row Level Security on database tables
- Edge Function acts as secure proxy

## License

MIT

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed technical documentation.
