# The Queue (`~/the-queue`)

Ultra-minimalist, Apple Liquid Glass mobile-first client feedback & project queue PWA backed by Cloudflare Workers + D1 + live `/mcp` endpoint. Designed to be developed and operated collaboratively by **Google Antigravity** and **Claude Code**.

## Live Production URLs
- **Client Mobile PWA (GF Elite):** `https://the-queue.mikebianchini.workers.dev/?w=gfuchselite`
- **Builder Admin Console:** `https://the-queue.mikebianchini.workers.dev/admin`
- **Live MCP Endpoint:** `https://the-queue.mikebianchini.workers.dev/mcp`
- **Health Check:** `https://the-queue.mikebianchini.workers.dev/api/health`

## Commands
- `npm run dev` — Local Vite dev server (`http://localhost:5173`) with built-in local JSON `/api/*` middleware (`server/viteApiPlugin.ts`)
- `npm run typecheck` — TypeScript check (`tsc --noEmit`)
- `npm run build` — Typecheck + Vite production build (`dist/`)
- `npm run deploy` — Build PWA and deploy Worker + Static Assets to Cloudflare (`the-queue`)
- `npm run cf:migrate` — Apply pending D1 SQL migrations remotely (`worker/migrations/`)
- `npx wrangler secret put GEMINI_API_KEY` — Enable live Gemini (`gemini-4-hydrogen`) Smart Intake on the deployed Worker

## Architecture
- `src/` — React 19 + TypeScript + Tailwind CSS v4 PWA (`Apple Liquid Glass` Light & OLED Dark themes, `Plus Jakarta Sans` brand lockup, `allo-font` for `GF Elite`, pointer-event drag-to-reorder, conversational task notes with image attachments).
- `server/` — Local Vite dev API middleware mirroring the production Worker routes (`server/.local-db.json` is gitignored).
- `worker/` — Production Cloudflare Worker (`worker/src/index.ts`), D1 SQL migrations (`worker/migrations/0001_init.sql`), Gemini Smart Intake (`worker/src/intake.ts`), and JSON-RPC MCP server (`worker/src/mcp.ts`).
- `wrangler.jsonc` — Root Cloudflare config (account `bdca7bf1af5e52cc39938599c60c4b3a`, D1 `the-queue-db`, Static Assets `./dist`, observability logs + traces enabled).

## MCP Tools (`/mcp`)
Available to both **Claude Code** and **Antigravity**:
- `list_queue({ workspaceSlug?, status? })` — Read client queues and conversation notes
- `update_item_status({ id, status })` — Move tasks between `later` (Up Next), `building` (Building Now), and `done` (Shipped)
- `add_builder_note({ itemId, body, authorName? })` — Post a builder reply directly into the client's mobile task thread

### Per-client MCP link (`/mcp/c/<slug>/<key>`)
Added as a custom connector inside each client's own Claude project. Locked to that client's tasks: `list_tasks`, `get_task`, `reply_to_client`, `set_task_status`. The key lives in the Worker secret `QUEUE_MCP_KEY_<SLUG>` (min 32 chars); a wrong key, unknown client or unset secret all return 404.

## Conventions
- Keep client mobile UI strictly minimalist: single-line cards, no category pills or clutter on the client list.
- Always run `npm run typecheck && npm run build` before `npm run deploy`.
- Never commit `.env` or API keys.
