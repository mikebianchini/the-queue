# The Queue

Ultra-minimalist, Apple-native client feedback and project queue PWA backed by a Cloudflare Worker + D1 + R2 + MCP-ready architecture.

## Quick Start (Local Preview)

```bash
npm install
npm run dev
```

- **Client Mobile View (pre-seeded):** `http://localhost:5173/?w=gfuchselite`
- **Builder Admin Console:** `http://localhost:5173/admin`

### Enable Live Gemini Smart Intake

Copy `.env.example` to `.env` and set `GEMINI_API_KEY`:

```bash
cp .env.example .env
```

When `GEMINI_API_KEY` is set, `POST /api/items` calls Gemini (`gemini-4-hydrogen` via `@google/genai`) to split multi-part notes, generate 5–8 word headlines, classify items internally (`bug` / `tweak` / `feature`), and deduplicate against open items. When omitted, it automatically uses the built-in smart fallback splitter so everything works immediately offline/locally.

## Production Deployment

- **Frontend (GitHub Pages):** Run `npm run build` and publish `dist/`. Set `VITE_API_BASE_URL` to your deployed Worker URL when ready.
- **Backend (Cloudflare Worker + D1 + R2 + MCP):** See `worker/wrangler.jsonc`, `worker/migrations/0001_init.sql`, and `worker/src/mcp.ts`.
