import type {
  AgentDispatch,
  DispatchAgent,
  DispatchStatus,
  ItemCategory,
  ItemStatus,
  NoteAuthor,
  NoteReaction,
  QueueItem,
  ScopeStatus,
  TaskEvent,
  TaskEventActor,
  TaskNote,
  UpdateItemPatch,
  Workspace,
} from '../../src/types/queue';
import { createSeedItems, SEED_WORKSPACES } from '../../src/lib/seed';
import { buildClaudeCodePrompt } from '../../src/lib/promptBuilder';
import { extractClientBrand } from './brandImport';
import {
  analyzeWorkerIntake,
  generateTitleFromTaskInput,
  suggestUpdatedTitle,
  summarizeTaskDescription,
} from './intake';
import { handleMcpRequest } from './mcp';
import { handleClientMcpRequest, keysMatch, mcpKeySecretName } from './clientMcp';
import {
  deletePushSubscription,
  getOrCreateVapidConfig,
  getPushStatus,
  notifyBuilders,
  upsertPushSubscription,
  validatePushSubscriptionInput,
} from './push';
import {
  deriveStartedAt,
  ensureTimelineTables,
  loadEarliestDispatchesByItem,
  loadEventsByItem,
  recordTaskEvent,
} from './timeline';
import {
  deleteWorkspaceEmailSettings,
  formatFromHeader,
  getEmailConfigState,
  getWorkspaceEmailSettings,
  maybeSendAutoClientEmail,
  recordDeliveryOutcome,
  renderClientDigestEmail,
  renderTaskUpdateEmail,
  renderTestEmail,
  saveEmailConfig,
  saveWorkspaceEmailSettings,
  sendViaResend,
  toPublicEmailSettings,
} from './email';
import { parseEmailList } from '../../src/lib/emailDraft';
import type { UpdateEmailConfigInput } from '../../src/types/queue';

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  GEMINI_API_KEY?: string;
  GITHUB_TOKEN?: string;
  ALLOWED_ORIGIN?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string;
  VAPID_SUBJECT?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  EMAIL_FROM_NAME?: string;
  EMAIL_REPLY_TO?: string;
}

interface WorkspaceRow {
  slug: string;
  name: string;
  subtitle: string | null;
  logo_url: string | null;
  title_font: string | null;
  repo_path: string | null;
  github_repo: string | null;
  website_url?: string | null;
  accent_color?: string | null;
  google_font_url?: string | null;
  claude_project_url: string | null;
  claude_fire_url: string | null;
}

interface ItemRow {
  id: string;
  workspace_slug: string;
  title: string;
  description: string;
  raw_input: string;
  status: ItemStatus;
  starred: number;
  sort_order: number;
  category: ItemCategory;
  scope_status: ScopeStatus;
  quote_amount: number | null;
  screenshot_url: string | null;
  screenshot_reactions_json?: string | null;
  notes_text?: string | null;
  notes_images_json?: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

interface NoteRow {
  id: string;
  item_id: string;
  author: NoteAuthor;
  author_name: string;
  body: string;
  image_url: string | null;
  reactions_json?: string | null;
  created_at: string;
}

interface DispatchRow {
  id: string;
  item_id: string;
  workspace_slug: string;
  agent: DispatchAgent;
  status: DispatchStatus;
  target_repo: string | null;
  target_path: string | null;
  prompt: string;
  external_url: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

function mapDispatch(row: DispatchRow): AgentDispatch {
  return {
    id: row.id,
    itemId: row.item_id,
    workspaceSlug: row.workspace_slug,
    agent: row.agent,
    status: row.status,
    targetRepo: row.target_repo,
    targetPath: row.target_path,
    prompt: row.prompt,
    externalUrl: row.external_url,
    error: row.error,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const CLAUDE_FIRE_BETA = 'experimental-cc-routine-2026-04-01';

function sanitizeFireToken(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .replace(/^Authorization:\s*/i, '')
    .replace(/^Bearer\s+/i, '')
    .replace(/['"\\]+$/g, '')
    .trim();
}

/** Worker secret holding a client's scheduled-task API token, e.g. CLAUDE_FIRE_TOKEN_GFUCHSELITE */
function fireTokenSecretName(slug: string): string {
  return `CLAUDE_FIRE_TOKEN_${slug.toUpperCase().replace(/[^A-Z0-9]+/g, '_')}`;
}

/** Only ever send a client's token to Anthropic's routine fire endpoint. */
function isClaudeFireUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === 'https:' &&
      u.hostname === 'api.anthropic.com' &&
      /^\/v1\/claude_code\/routines\/[^/]+\/fire$/.test(u.pathname)
    );
  } catch {
    return false;
  }
}

function corsHeaders(origin: string): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization',
  };
}

function jsonResponse(body: unknown, status = 200, origin = '*'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders(origin),
    },
  });
}

function mapWorkspace(row: WorkspaceRow): Workspace {
  return {
    slug: row.slug,
    name: row.name,
    subtitle: row.subtitle ?? undefined,
    logoUrl: row.logo_url ?? undefined,
    titleFont: row.title_font ?? undefined,
    repoPath: row.repo_path ?? undefined,
    githubRepo: row.github_repo ?? undefined,
    websiteUrl: row.website_url ?? undefined,
    accentColor: row.accent_color ?? undefined,
    googleFontUrl: row.google_font_url ?? undefined,
    claudeProjectUrl: row.claude_project_url ?? undefined,
    claudeFireUrl: row.claude_fire_url ?? undefined,
  };
}

function parseReactions(raw?: string | null): NoteReaction[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is NoteReaction =>
        Boolean(r && typeof r.emoji === 'string' && (r.author === 'client' || r.author === 'builder')),
    );
  } catch {
    return [];
  }
}

function mapNote(row: NoteRow): TaskNote {
  return {
    id: row.id,
    author: row.author,
    authorName: row.author_name,
    body: row.body,
    imageUrl: row.image_url,
    reactions: parseReactions(row.reactions_json),
    createdAt: row.created_at,
  };
}

function parseStringArray(raw?: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is string => typeof v === 'string' && v.length > 0);
  } catch {
    return [];
  }
}

function mapItem(
  row: ItemRow,
  notes: TaskNote[],
  events: TaskEvent[] = [],
  startedAt: string | null = null,
): QueueItem {
  return {
    id: row.id,
    workspaceSlug: row.workspace_slug,
    title: row.title,
    description: row.description,
    rawInput: row.raw_input,
    status: row.status,
    starred: Boolean(row.starred),
    sortOrder: row.sort_order ?? 0,
    category: row.category,
    scopeStatus: row.scope_status,
    quoteAmount: row.quote_amount,
    screenshotUrl: row.screenshot_url,
    screenshotReactions: parseReactions(row.screenshot_reactions_json),
    notesText: row.notes_text ?? null,
    notesImages: parseStringArray(row.notes_images_json),
    notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    startedAt,
    completedAt: row.completed_at,
    events,
  };
}

async function seedIfEmpty(db: D1Database): Promise<void> {
  const countRow = await db
    .prepare('SELECT COUNT(*) as count FROM items')
    .first<{ count: number }>();

  if ((countRow?.count ?? 0) > 0) return;

  for (const ws of SEED_WORKSPACES) {
    await db
      .prepare(
        'INSERT OR IGNORE INTO workspaces (slug, name, subtitle, logo_url, title_font) VALUES (?, ?, ?, ?, ?)',
      )
      .bind(ws.slug, ws.name, ws.subtitle ?? null, ws.logoUrl ?? null, ws.titleFont ?? null)
      .run();
  }

  for (const item of createSeedItems()) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO items
          (id, workspace_slug, title, description, raw_input, status, starred, sort_order, category, scope_status, quote_amount, screenshot_url, created_at, updated_at, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        item.id,
        item.workspaceSlug,
        item.title,
        item.description,
        item.rawInput,
        item.status,
        item.starred ? 1 : 0,
        item.sortOrder,
        item.category,
        item.scopeStatus,
        item.quoteAmount,
        item.screenshotUrl,
        item.createdAt,
        item.updatedAt,
        item.completedAt,
      )
      .run();

    for (const note of item.notes ?? []) {
      await db
        .prepare(
          `INSERT OR IGNORE INTO task_notes (id, item_id, author, author_name, body, image_url, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          note.id,
          item.id,
          note.author,
          note.authorName,
          note.body,
          note.imageUrl ?? null,
          note.createdAt,
        )
        .run();
    }
  }
}

async function ensureWorkspace(db: D1Database, slug: string): Promise<void> {
  const formatted = slug
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  await db
    .prepare('INSERT OR IGNORE INTO workspaces (slug, name) VALUES (?, ?)')
    .bind(slug, formatted)
    .run();
}

async function listQueueFromDb(
  db: D1Database,
  workspaceSlug?: string,
  status?: ItemStatus,
): Promise<{ workspaces: Workspace[]; items: QueueItem[] }> {
  await seedIfEmpty(db);
  await ensureTimelineTables(db);
  if (workspaceSlug) {
    await ensureWorkspace(db, workspaceSlug);
  }

  const wsResult = await db
    .prepare(
      'SELECT slug, name, subtitle, logo_url, title_font, repo_path, github_repo, website_url, accent_color, google_font_url, claude_project_url, claude_fire_url FROM workspaces ORDER BY created_at ASC',
    )
    .all<WorkspaceRow>();

  const conditions: string[] = [];
  const binds: unknown[] = [];
  if (workspaceSlug) {
    conditions.push('workspace_slug = ?');
    binds.push(workspaceSlug);
  }
  if (status) {
    conditions.push('status = ?');
    binds.push(status);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const [itemsResult, notesResult, eventsByItem, earliestDispatches] = await Promise.all([
    db
      .prepare(`SELECT * FROM items ${where} ORDER BY sort_order ASC, updated_at DESC`)
      .bind(...binds)
      .all<ItemRow>(),
    db.prepare('SELECT * FROM task_notes ORDER BY created_at ASC').all<NoteRow>(),
    loadEventsByItem(db),
    loadEarliestDispatchesByItem(db),
  ]);

  const notesByItem = new Map<string, TaskNote[]>();
  for (const row of notesResult.results ?? []) {
    const list = notesByItem.get(row.item_id) ?? [];
    list.push(mapNote(row));
    notesByItem.set(row.item_id, list);
  }

  return {
    workspaces: (wsResult.results ?? []).map(mapWorkspace),
    items: (itemsResult.results ?? []).map((row) => {
      const events = eventsByItem.get(row.id) ?? [];
      const startedAt = deriveStartedAt(row, events, earliestDispatches.get(row.id));
      return mapItem(row, notesByItem.get(row.id) ?? [], events, startedAt);
    }),
  };
}

async function getItemById(db: D1Database, id: string): Promise<QueueItem | null> {
  await ensureTimelineTables(db);
  const row = await db.prepare('SELECT * FROM items WHERE id = ?').bind(id).first<ItemRow>();
  if (!row) return null;
  const [notesRes, eventsByItem, earliestDispatches] = await Promise.all([
    db
      .prepare('SELECT * FROM task_notes WHERE item_id = ? ORDER BY created_at ASC')
      .bind(id)
      .all<NoteRow>(),
    loadEventsByItem(db, id),
    loadEarliestDispatchesByItem(db, id),
  ]);
  const events = eventsByItem.get(id) ?? [];
  const startedAt = deriveStartedAt(row, events, earliestDispatches.get(id));
  return mapItem(row, (notesRes.results ?? []).map(mapNote), events, startedAt);
}

async function patchItemInDb(
  db: D1Database,
  id: string,
  patch: UpdateItemPatch,
  geminiApiKey?: string,
  eventContext?: { actor?: TaskEventActor; detail?: string | null },
  emailContext?: { env: Env; ctx?: ExecutionContext; baseUrl: string },
): Promise<QueueItem | null> {
  const existing = await getItemById(db, id);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextStatus = patch.status ?? existing.status;
  let completedAt = existing.completedAt;
  if (nextStatus === 'done' && existing.status !== 'done') {
    completedAt = now;
  } else if (nextStatus !== 'done') {
    completedAt = null;
  }

  const nextNotesText =
    patch.notesText !== undefined ? patch.notesText : (existing.notesText ?? null);
  const nextNotesImages =
    patch.notesImages !== undefined ? patch.notesImages : (existing.notesImages ?? []);
  const nextTitle = patch.title ?? existing.title;

  let nextDescription = patch.description ?? existing.description;
  if (patch.notesText !== undefined && patch.description === undefined) {
    nextDescription = await summarizeTaskDescription(
      {
        title: nextTitle,
        rawInput: existing.rawInput,
        notesText: nextNotesText,
        comments: existing.notes ?? [],
      },
      geminiApiKey,
    );
  }

  await db
    .prepare(
      `UPDATE items
       SET status = ?, starred = ?, category = ?, scope_status = ?, quote_amount = ?, screenshot_url = ?, notes_text = ?, notes_images_json = ?, title = ?, description = ?, completed_at = ?, updated_at = ?
       WHERE id = ?`,
    )
    .bind(
      nextStatus,
      (patch.starred ?? existing.starred) ? 1 : 0,
      patch.category ?? existing.category,
      patch.scopeStatus ?? existing.scopeStatus,
      patch.quoteAmount !== undefined ? patch.quoteAmount : existing.quoteAmount,
      patch.screenshotUrl !== undefined ? patch.screenshotUrl : existing.screenshotUrl,
      nextNotesText,
      JSON.stringify(nextNotesImages),
      nextTitle,
      nextDescription,
      completedAt,
      now,
      id,
    )
    .run();

  if (nextStatus !== existing.status) {
    await recordTaskEvent(db, {
      itemId: id,
      type: 'status_changed',
      fromStatus: existing.status,
      toStatus: nextStatus,
      actor: eventContext?.actor ?? 'builder',
      detail: eventContext?.detail ?? null,
      createdAt: now,
    });
  }

  const updated = await getItemById(db, id);
  if (updated && emailContext && nextStatus !== existing.status) {
    if (nextStatus === 'done') {
      scheduleBackground(
        emailContext.ctx,
        maybeSendAutoClientEmail(db, emailContext.env, {
          trigger: 'shipped',
          item: updated,
          baseUrl: emailContext.baseUrl,
          actor: eventContext?.actor ?? 'builder',
        }),
      );
    } else if (nextStatus === 'building') {
      scheduleBackground(
        emailContext.ctx,
        maybeSendAutoClientEmail(db, emailContext.env, {
          trigger: 'started',
          item: updated,
          baseUrl: emailContext.baseUrl,
          actor: eventContext?.actor ?? 'builder',
        }),
      );
    }
  }
  return updated;
}

async function refreshItemDescriptionFromNotesAndComments(
  db: D1Database,
  itemId: string,
  geminiApiKey?: string,
): Promise<QueueItem | null> {
  const existing = await getItemById(db, itemId);
  if (!existing) return null;
  const nextDescription = await summarizeTaskDescription(
    {
      title: existing.title,
      rawInput: existing.rawInput,
      notesText: existing.notesText,
      comments: existing.notes ?? [],
    },
    geminiApiKey,
  );
  await db
    .prepare('UPDATE items SET description = ?, updated_at = ? WHERE id = ?')
    .bind(nextDescription, new Date().toISOString(), itemId)
    .run();
  return getItemById(db, itemId);
}

async function addNoteInDb(
  db: D1Database,
  itemId: string,
  params: {
    author: NoteAuthor;
    authorName?: string;
    body: string;
    imageUrl?: string | null;
  },
): Promise<{ item: QueueItem; note: TaskNote } | null> {
  const existing = await getItemById(db, itemId);
  if (!existing) return null;

  const ws = await db
    .prepare('SELECT name FROM workspaces WHERE slug = ?')
    .bind(existing.workspaceSlug)
    .first<{ name: string }>();

  const now = new Date().toISOString();
  const note: TaskNote = {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    author: params.author,
    authorName:
      params.authorName?.trim() ||
      (params.author === 'builder' ? 'Mike' : ws?.name ?? 'Client'),
    body: params.body.trim(),
    imageUrl: params.imageUrl ?? null,
    createdAt: now,
  };

  await db
    .prepare(
      'INSERT INTO task_notes (id, item_id, author, author_name, body, image_url, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )
    .bind(
      note.id,
      itemId,
      note.author,
      note.authorName,
      note.body,
      note.imageUrl ?? null,
      note.createdAt,
    )
    .run();

  await db.prepare('UPDATE items SET updated_at = ? WHERE id = ?').bind(now, itemId).run();

  const updated = await getItemById(db, itemId);
  return updated ? { item: updated, note } : null;
}

function scheduleBackground(
  ctx: ExecutionContext | undefined,
  promise: Promise<unknown>,
): void {
  const safe = promise.catch(() => undefined);
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(safe);
  }
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const origin = env.ALLOWED_ORIGIN || '*';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    try {
      // Dynamic PWA manifest so /admin and /?w=<slug> each install to their exact start_url
      if (url.pathname === '/manifest.json' && request.method === 'GET') {
        const isAdmin = url.searchParams.get('mode') === 'admin';
        const wsSlug = url.searchParams.get('w')?.trim().toLowerCase();

        let name = 'The Queue';
        let shortName = 'The Queue';
        let startUrl = '/';

        if (isAdmin) {
          name = 'The Queue Admin';
          shortName = 'Queue Admin';
          startUrl = '/admin';
        } else if (wsSlug) {
          startUrl = `/?w=${encodeURIComponent(wsSlug)}`;
          const wsRow = await env.DB
            .prepare('SELECT name FROM workspaces WHERE slug = ?')
            .bind(wsSlug)
            .first<{ name: string }>()
            .catch(() => null);
          if (wsRow?.name) {
            name = `${wsRow.name} · The Queue`;
            shortName = wsRow.name.slice(0, 12);
          }
        }

        const manifest = {
          name,
          short_name: shortName,
          description: 'Ultra-minimal client feedback and project queue.',
          start_url: startUrl,
          scope: '/',
          display: 'standalone',
          background_color: '#E6EBF2',
          theme_color: '#E6EBF2',
          orientation: 'any',
          icons: [
            {
              src: '/icons/icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any maskable',
            },
            {
              src: '/icons/icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any maskable',
            },
            {
              src: '/icons/icon.svg',
              sizes: 'any',
              type: 'image/svg+xml',
              purpose: 'any',
            },
          ],
        };

        return new Response(JSON.stringify(manifest, null, 2), {
          status: 200,
          headers: {
            'Content-Type': 'application/manifest+json; charset=utf-8',
            'Cache-Control': 'no-cache',
          },
        });
      }

      // Inject route-specific manifest href into index.html for /admin and /?w=<slug>
      if (
        request.method === 'GET' &&
        (url.pathname === '/' || url.pathname === '/admin' || url.pathname === '/admin/') &&
        env.ASSETS
      ) {
        // Fetch "/" directly from ASSETS (fetching "/index.html" returns a 307 redirect with an empty body)
        const assetRes = await env.ASSETS.fetch(new Request(new URL('/', url.origin), { method: 'GET' }));
        if (!assetRes.ok) {
          return env.ASSETS.fetch(request);
        }
        let html = await assetRes.text();
        const isAdmin = url.pathname.startsWith('/admin');
        const wsSlug = url.searchParams.get('w')?.trim().toLowerCase();

        const manifestHref = isAdmin
          ? '/manifest.json?mode=admin'
          : wsSlug
            ? `/manifest.json?w=${encodeURIComponent(wsSlug)}`
            : '/manifest.json';

        html = html.replace('href="./manifest.json"', `href="${manifestHref}"`);
        if (isAdmin) {
          html = html
            .replace('<title>The Queue</title>', '<title>The Queue Admin</title>')
            .replace(
              'content="The Queue" />',
              'content="Queue Admin" />',
            );
        }

        return new Response(html, {
          status: 200,
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache',
          },
        });
      }

      // Health check
      if (url.pathname === '/api/health') {
        return jsonResponse({ ok: true, service: 'the-queue' }, 200, origin);
      }

      // GET /api/push/public-key (VAPID public key for browser PushManager.subscribe)
      if (url.pathname === '/api/push/public-key' && request.method === 'GET') {
        const vapid = await getOrCreateVapidConfig(env.DB, env);
        return jsonResponse({ publicKey: vapid.publicKey }, 200, origin);
      }

      // GET /api/push/status?endpoint=...
      if (url.pathname === '/api/push/status' && request.method === 'GET') {
        const endpoint = url.searchParams.get('endpoint')?.trim() || undefined;
        const status = await getPushStatus(env.DB, endpoint);
        return jsonResponse(status, 200, origin);
      }

      // POST /api/push/subscribe
      if (url.pathname === '/api/push/subscribe' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        const validated = validatePushSubscriptionInput(body);
        if (!validated.ok) {
          return jsonResponse({ error: validated.error }, 400, origin);
        }
        const status = await upsertPushSubscription(env.DB, validated.value);
        return jsonResponse(status, 200, origin);
      }

      // POST /api/push/unsubscribe
      if (url.pathname === '/api/push/unsubscribe' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { endpoint?: string };
        const endpoint = (body.endpoint || '').trim();
        if (!endpoint) {
          return jsonResponse({ error: 'endpoint is required' }, 400, origin);
        }
        const status = await deletePushSubscription(env.DB, endpoint);
        return jsonResponse(status, 200, origin);
      }

      // POST /api/push/test
      if (url.pathname === '/api/push/test' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { endpoint?: string };
        const targetEndpoint = body.endpoint?.trim() || undefined;
        const result = await notifyBuilders(
          env.DB,
          env,
          'test',
          {
            title: 'The Queue · Test Alert',
            body: 'Notifications are live! You will get alerts when customers submit tasks or comments.',
            url: '/admin',
            tag: 'the-queue-test',
            badge: 1,
          },
          targetEndpoint,
        );
        return jsonResponse(result, 200, origin);
      }

      // GET /api/email/config (Never leaks Resend API key)
      if (url.pathname === '/api/email/config' && request.method === 'GET') {
        const state = await getEmailConfigState(env.DB, env);
        return jsonResponse(toPublicEmailSettings(state), 200, origin);
      }

      // POST /api/email/config (Save sender settings & auto-email toggles from Admin UI)
      if (url.pathname === '/api/email/config' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as UpdateEmailConfigInput;
        try {
          const updated = await saveEmailConfig(env.DB, env, body);
          return jsonResponse(updated, 200, origin);
        } catch (err) {
          return jsonResponse(
            { error: err instanceof Error ? err.message : 'Invalid email configuration' },
            400,
            origin,
          );
        }
      }

      // POST /api/email/test (Send a test message via Resend)
      if (url.pathname === '/api/email/test' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { to?: string | string[] };
        const parsed = parseEmailList(body.to);
        if (parsed.invalid.length > 0 || parsed.valid.length === 0) {
          return jsonResponse(
            { ok: false, error: 'Enter a valid email address to send a test.' },
            400,
            origin,
          );
        }
        const state = await getEmailConfigState(env.DB, env);
        if (!state.configured) {
          return jsonResponse(
            { ok: false, error: 'Add your Resend API Key and From Email first.' },
            400,
            origin,
          );
        }
        const rendered = renderTestEmail({
          fromName: state.fromName,
          baseUrl: url.origin,
          timeZone: state.timezone,
        });
        const sendRes = await sendViaResend({
          apiKey: state.effectiveApiKey,
          from: formatFromHeader(state.fromEmail, state.fromName),
          to: parsed.valid,
          replyTo: state.replyTo || undefined,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });
        await recordDeliveryOutcome(env.DB, {
          ok: sendRes.ok,
          error: sendRes.ok ? undefined : sendRes.error,
        });
        if (!sendRes.ok) {
          return jsonResponse({ ok: false, error: sendRes.error }, 502, origin);
        }
        return jsonResponse({ ok: true, id: sendRes.id, sentTo: parsed.valid }, 200, origin);
      }

      // POST /api/email/send (Manual single-task update or client queue digest)
      if (url.pathname === '/api/email/send' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          workspaceSlug?: string;
          itemId?: string | null;
          to?: string | string[];
          subject?: string;
          customMessage?: string | null;
          saveRecipientsToWorkspace?: boolean;
        };
        const workspaceSlug = (body.workspaceSlug || '').trim().toLowerCase();
        if (!workspaceSlug) {
          return jsonResponse({ ok: false, error: 'workspaceSlug is required' }, 400, origin);
        }

        const state = await getEmailConfigState(env.DB, env);
        if (!state.configured) {
          return jsonResponse(
            { ok: false, error: 'Resend is not configured yet. Set it up in Notifications → Client Emails.' },
            400,
            origin,
          );
        }

        let recipients: string[] = [];
        if (body.to !== undefined) {
          const parsed = parseEmailList(body.to);
          if (parsed.invalid.length > 0) {
            return jsonResponse(
              { ok: false, error: `Invalid email address: ${parsed.invalid.join(', ')}` },
              400,
              origin,
            );
          }
          recipients = parsed.valid;
        } else {
          recipients = state.workspaces[workspaceSlug]?.emails ?? [];
        }

        if (recipients.length === 0) {
          return jsonResponse(
            { ok: false, error: 'Add at least one recipient email address.' },
            400,
            origin,
          );
        }

        if (body.saveRecipientsToWorkspace) {
          await saveWorkspaceEmailSettings(env.DB, workspaceSlug, recipients);
        }

        const wsRow = await env.DB
          .prepare(
            'SELECT slug, name, subtitle, logo_url, title_font, accent_color, website_url, repo_path, github_repo, google_font_url, claude_project_url, claude_fire_url FROM workspaces WHERE slug = ?',
          )
          .bind(workspaceSlug)
          .first<WorkspaceRow>();
        const workspace: Workspace = wsRow
          ? mapWorkspace(wsRow)
          : { slug: workspaceSlug, name: workspaceSlug };

        const from = formatFromHeader(state.fromEmail, state.fromName);
        if (body.itemId) {
          const item = await getItemById(env.DB, body.itemId);
          if (!item) {
            return jsonResponse({ ok: false, error: 'Task not found' }, 404, origin);
          }
          const rendered = renderTaskUpdateEmail({
            trigger: 'manual',
            workspace,
            item,
            baseUrl: url.origin,
            timeZone: state.timezone,
            customSubject: body.subject,
            customMessage: body.customMessage,
          });
          const sendRes = await sendViaResend({
            apiKey: state.effectiveApiKey,
            from,
            to: recipients,
            replyTo: state.replyTo || undefined,
            subject: rendered.subject,
            html: rendered.html,
            text: rendered.text,
          });
          await recordDeliveryOutcome(env.DB, {
            ok: sendRes.ok,
            error: sendRes.ok ? undefined : sendRes.error,
          });
          if (!sendRes.ok) {
            return jsonResponse({ ok: false, error: sendRes.error }, 502, origin);
          }
          await recordTaskEvent(env.DB, {
            itemId: item.id,
            type: 'emailed',
            fromStatus: item.status,
            toStatus: item.status,
            actor: 'builder',
            detail: `Manual update · ${recipients.length} ${recipients.length === 1 ? 'recipient' : 'recipients'}`,
          });
          const refreshedItem = await getItemById(env.DB, item.id);
          return jsonResponse(
            {
              ok: true,
              id: sendRes.id,
              sentTo: recipients,
              item: refreshedItem ?? item,
            },
            200,
            origin,
          );
        }

        // Digest email across client's queue
        const queueData = await listQueueFromDb(env.DB, workspaceSlug);
        const rendered = renderClientDigestEmail({
          workspace,
          items: queueData.items,
          baseUrl: url.origin,
          timeZone: state.timezone,
          customSubject: body.subject,
          customMessage: body.customMessage,
        });
        const sendRes = await sendViaResend({
          apiKey: state.effectiveApiKey,
          from,
          to: recipients,
          replyTo: state.replyTo || undefined,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        });
        await recordDeliveryOutcome(env.DB, {
          ok: sendRes.ok,
          error: sendRes.ok ? undefined : sendRes.error,
        });
        if (!sendRes.ok) {
          return jsonResponse({ ok: false, error: sendRes.error }, 502, origin);
        }
        return jsonResponse({ ok: true, id: sendRes.id, sentTo: recipients }, 200, origin);
      }

      // POST /api/workspaces/import-brand (Auto-pull logo, font, accent, name & tagline from website + GitHub repo)
      if (url.pathname === '/api/workspaces/import-brand' && request.method === 'POST') {
        const body = (await request.json()) as {
          websiteUrl?: string;
          githubRepo?: string;
        };
        if (!body.websiteUrl?.trim() && !body.githubRepo?.trim()) {
          return jsonResponse(
            { error: 'Enter a Website URL or GitHub Repo first.' },
            400,
            origin,
          );
        }
        const brand = await extractClientBrand({
          websiteUrl: body.websiteUrl,
          githubRepo: body.githubRepo,
          githubToken: env.GITHUB_TOKEN,
        });
        return jsonResponse({ brand }, 200, origin);
      }

      // POST /api/workspaces (Create client workspace)
      if (url.pathname === '/api/workspaces' && request.method === 'POST') {
        const body = (await request.json()) as {
          slug?: string;
          name?: string;
          subtitle?: string;
          logoUrl?: string | null;
          titleFont?: string | null;
          repoPath?: string | null;
          githubRepo?: string | null;
          websiteUrl?: string | null;
          accentColor?: string | null;
          googleFontUrl?: string | null;
          claudeProjectUrl?: string | null;
          claudeFireUrl?: string | null;
          contactEmails?: string[] | string;
          emailAutoNotify?: boolean;
        };
        const name = (body.name || '').trim();
        const slug = (body.slug || name)
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        if (!name || !slug) {
          return jsonResponse({ error: 'Workspace name and slug are required' }, 400, origin);
        }

        let validatedEmails: string[] | undefined;
        if (body.contactEmails !== undefined) {
          const parsed = parseEmailList(body.contactEmails);
          if (parsed.invalid.length > 0) {
            return jsonResponse(
              { error: `Invalid email address: ${parsed.invalid.join(', ')}` },
              400,
              origin,
            );
          }
          validatedEmails = parsed.valid;
        }

        await env.DB
          .prepare(
            `INSERT INTO workspaces (slug, name, subtitle, logo_url, title_font, repo_path, github_repo, website_url, accent_color, google_font_url, claude_project_url, claude_fire_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(slug) DO UPDATE SET
               name = excluded.name,
               subtitle = excluded.subtitle,
               logo_url = excluded.logo_url,
               title_font = excluded.title_font,
               repo_path = excluded.repo_path,
               github_repo = excluded.github_repo,
               website_url = excluded.website_url,
               accent_color = excluded.accent_color,
               google_font_url = excluded.google_font_url,
               claude_project_url = excluded.claude_project_url,
               claude_fire_url = excluded.claude_fire_url`,
          )
          .bind(
            slug,
            name,
            body.subtitle?.trim() || null,
            body.logoUrl ?? null,
            body.titleFont?.trim() || null,
            body.repoPath?.trim() || null,
            body.githubRepo?.trim() || null,
            body.websiteUrl?.trim() || null,
            body.accentColor?.trim() || null,
            body.googleFontUrl?.trim() || null,
            body.claudeProjectUrl?.trim() || null,
            body.claudeFireUrl?.trim() || null,
          )
          .run();

        let savedEmailSettings = await getWorkspaceEmailSettings(env.DB, slug);
        if (validatedEmails !== undefined || body.emailAutoNotify !== undefined) {
          savedEmailSettings = await saveWorkspaceEmailSettings(
            env.DB,
            slug,
            validatedEmails ?? savedEmailSettings.emails,
            body.emailAutoNotify,
          );
        }

        const row = await env.DB
          .prepare(
            'SELECT slug, name, subtitle, logo_url, title_font, repo_path, github_repo, website_url, accent_color, google_font_url, claude_project_url, claude_fire_url FROM workspaces WHERE slug = ?',
          )
          .bind(slug)
          .first<WorkspaceRow>();
        const workspace: Workspace = {
          ...(row ? mapWorkspace(row) : { slug, name }),
          contactEmails: savedEmailSettings.emails,
          emailAutoNotify: savedEmailSettings.autoNotify,
        };
        return jsonResponse({ workspace }, 201, origin);
      }

      // GET /api/workspaces/:slug/claude-status (Booleans only — never leaks secret values)
      const wsStatusMatch = url.pathname.match(/^\/api\/workspaces\/([^/]+)\/claude-status$/);
      if (wsStatusMatch && request.method === 'GET') {
        const slug = decodeURIComponent(wsStatusMatch[1]).toLowerCase();
        const existing = await env.DB
          .prepare('SELECT slug, claude_fire_url, claude_fire_token, mcp_key FROM workspaces WHERE slug = ?')
          .bind(slug)
          .first<{
            slug: string;
            claude_fire_url: string | null;
            claude_fire_token?: string | null;
            mcp_key?: string | null;
          }>();
        if (!existing) {
          return jsonResponse({ error: 'Workspace not found' }, 404, origin);
        }
        const fireSecretName = fireTokenSecretName(slug);
        const mcpSecretName = mcpKeySecretName(slug);
        const envMap = env as unknown as Record<string, unknown>;
        const hasFireUrl = Boolean(existing.claude_fire_url && isClaudeFireUrl(existing.claude_fire_url));
        const hasFireToken =
          (typeof envMap[fireSecretName] === 'string' &&
            (envMap[fireSecretName] as string).trim().length > 0) ||
          Boolean(existing.claude_fire_token?.trim());
        const hasMcpKey =
          (typeof envMap[mcpSecretName] === 'string' &&
            (envMap[mcpSecretName] as string).trim().length > 0) ||
          Boolean(existing.mcp_key?.trim() && existing.mcp_key.trim().length >= 32);
        return jsonResponse(
          {
            slug,
            hasFireUrl,
            hasFireToken,
            hasMcpKey,
            fireSecretName,
            mcpSecretName,
          },
          200,
          origin,
        );
      }

      // POST /api/workspaces/:slug/claude-config (Save Fire URL, Fire Token, or MCP Key directly from Admin UI)
      const wsClaudeConfigMatch = url.pathname.match(/^\/api\/workspaces\/([^/]+)\/claude-config$/);
      if (wsClaudeConfigMatch && request.method === 'POST') {
        const slug = decodeURIComponent(wsClaudeConfigMatch[1]).toLowerCase();
        const existing = await env.DB
          .prepare('SELECT slug, claude_fire_url, claude_fire_token, mcp_key FROM workspaces WHERE slug = ?')
          .bind(slug)
          .first<{
            slug: string;
            claude_fire_url: string | null;
            claude_fire_token?: string | null;
            mcp_key?: string | null;
          }>();
        if (!existing) {
          return jsonResponse({ error: 'Workspace not found' }, 404, origin);
        }
        const body = (await request.json()) as {
          claudeFireUrl?: string | null;
          claudeFireToken?: string | null;
          mcpKey?: string | null;
        };

        const nextFireUrl =
          body.claudeFireUrl !== undefined
            ? body.claudeFireUrl?.trim() || null
            : existing.claude_fire_url;
        const nextFireToken =
          body.claudeFireToken !== undefined
            ? sanitizeFireToken(body.claudeFireToken) || null
            : (existing.claude_fire_token ?? null);
        const nextMcpKey =
          body.mcpKey !== undefined
            ? body.mcpKey?.trim() || null
            : (existing.mcp_key ?? null);

        if (nextMcpKey && nextMcpKey.length < 32) {
          return jsonResponse({ error: 'MCP key must be at least 32 characters' }, 400, origin);
        }

        await env.DB
          .prepare(
            'UPDATE workspaces SET claude_fire_url = ?, claude_fire_token = ?, mcp_key = ? WHERE slug = ?',
          )
          .bind(nextFireUrl, nextFireToken, nextMcpKey, slug)
          .run();

        const fireSecretName = fireTokenSecretName(slug);
        const mcpSecretName = mcpKeySecretName(slug);
        const envMap = env as unknown as Record<string, unknown>;
        return jsonResponse(
          {
            slug,
            hasFireUrl: Boolean(nextFireUrl && isClaudeFireUrl(nextFireUrl)),
            hasFireToken:
              (typeof envMap[fireSecretName] === 'string' &&
                (envMap[fireSecretName] as string).trim().length > 0) ||
              Boolean(nextFireToken),
            hasMcpKey:
              (typeof envMap[mcpSecretName] === 'string' &&
                (envMap[mcpSecretName] as string).trim().length > 0) ||
              Boolean(nextMcpKey && nextMcpKey.length >= 32),
            fireSecretName,
            mcpSecretName,
          },
          200,
          origin,
        );
      }

      // POST /api/workspaces/:slug/test-claude (Verify MCP key + optionally fire a live test ping to Claude)
      const wsTestClaudeMatch = url.pathname.match(/^\/api\/workspaces\/([^/]+)\/test-claude$/);
      if (wsTestClaudeMatch && request.method === 'POST') {
        const slug = decodeURIComponent(wsTestClaudeMatch[1]).toLowerCase();
        const body = (await request.json().catch(() => ({}))) as { sendPing?: boolean };
        const ws = await env.DB
          .prepare('SELECT slug, name, claude_fire_url, claude_fire_token, mcp_key FROM workspaces WHERE slug = ?')
          .bind(slug)
          .first<{
            slug: string;
            name: string;
            claude_fire_url: string | null;
            claude_fire_token?: string | null;
            mcp_key?: string | null;
          }>();
        if (!ws) {
          return jsonResponse({ error: 'Workspace not found' }, 404, origin);
        }

        const envMap = env as unknown as Record<string, unknown>;
        const fireSecret = envMap[fireTokenSecretName(slug)];
        const fireToken = sanitizeFireToken(
          typeof fireSecret === 'string' && fireSecret.trim()
            ? fireSecret
            : ws.claude_fire_token,
        );

        const mcpSecret = envMap[mcpKeySecretName(slug)];
        const mcpKey =
          typeof mcpSecret === 'string' && mcpSecret.trim().length >= 32
            ? mcpSecret.trim()
            : (ws.mcp_key?.trim() ?? '');

        const fireUrl = ws.claude_fire_url?.trim() ?? '';
        const hasValidFireUrl = Boolean(fireUrl && isClaudeFireUrl(fireUrl));
        const hasFireToken = Boolean(fireToken);
        const hasValidMcp = mcpKey.length >= 32;

        // Verify D1 read for this client's MCP scope
        const queueData = await listQueueFromDb(env.DB, slug);
        const mcpOk = hasValidMcp;
        const taskCount = queueData.items.length;

        let fireOk: boolean | null = null;
        let fireMessage = '';
        let sessionUrl: string | null = null;

        if (body.sendPing) {
          if (!hasValidFireUrl) {
            fireOk = false;
            fireMessage = 'Fire URL is missing or invalid.';
          } else if (!hasFireToken) {
            fireOk = false;
            fireMessage = 'Fire Token is missing — paste and save it in Step 2.';
          } else {
            try {
              const fireRes = await fetch(fireUrl, {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${fireToken}`,
                  'anthropic-beta': CLAUDE_FIRE_BETA,
                  'anthropic-version': '2023-06-01',
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  text: `# Task: Connection Test (${ws.name})\n\nThis is a quick connection test from The Queue. No code changes are needed — simply confirm you received this message and can call list_tasks from The Queue connector, then stop.`,
                }),
              });
              if (fireRes.ok) {
                const fired = (await fireRes.json().catch(() => ({}))) as {
                  claude_code_session_url?: string;
                };
                fireOk = true;
                sessionUrl = fired.claude_code_session_url ?? null;
                fireMessage = 'Connected! Claude accepted the test ping and started a thread.';
              } else {
                fireOk = false;
                const errText = await fireRes.text();
                fireMessage = `Claude API returned ${fireRes.status}: ${errText.slice(0, 140)}`;
              }
            } catch (err) {
              fireOk = false;
              fireMessage = err instanceof Error ? err.message : 'Network error reaching Claude API';
            }
          }
        }

        return jsonResponse(
          {
            mcpOk,
            taskCount,
            hasValidFireUrl,
            hasFireToken,
            fireOk,
            fireMessage,
            sessionUrl,
          },
          200,
          origin,
        );
      }

      // PATCH /api/workspaces/:slug
      const wsMatch = url.pathname.match(/^\/api\/workspaces\/([^/]+)$/);
      if (wsMatch && request.method === 'PATCH') {
        const slug = decodeURIComponent(wsMatch[1]).toLowerCase();
        const existing = await env.DB
          .prepare(
            'SELECT slug, name, subtitle, logo_url, title_font, repo_path, github_repo, website_url, accent_color, google_font_url, claude_project_url, claude_fire_url FROM workspaces WHERE slug = ?',
          )
          .bind(slug)
          .first<WorkspaceRow>();
        if (!existing) {
          return jsonResponse({ error: 'Workspace not found' }, 404, origin);
        }

        const patch = (await request.json()) as {
          name?: string;
          subtitle?: string;
          logoUrl?: string | null;
          titleFont?: string | null;
          repoPath?: string | null;
          githubRepo?: string | null;
          websiteUrl?: string | null;
          accentColor?: string | null;
          googleFontUrl?: string | null;
          claudeProjectUrl?: string | null;
          claudeFireUrl?: string | null;
          contactEmails?: string[] | string;
          emailAutoNotify?: boolean;
        };

        let validatedEmails: string[] | undefined;
        if (patch.contactEmails !== undefined) {
          const parsed = parseEmailList(patch.contactEmails);
          if (parsed.invalid.length > 0) {
            return jsonResponse(
              { error: `Invalid email address: ${parsed.invalid.join(', ')}` },
              400,
              origin,
            );
          }
          validatedEmails = parsed.valid;
        }

        const nextName = patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;
        const nextSubtitle =
          patch.subtitle !== undefined ? patch.subtitle.trim() || null : existing.subtitle;
        const nextLogo = patch.logoUrl !== undefined ? patch.logoUrl : existing.logo_url;
        const nextFont =
          patch.titleFont !== undefined ? patch.titleFont?.trim() || null : existing.title_font;
        const nextRepoPath =
          patch.repoPath !== undefined ? patch.repoPath?.trim() || null : existing.repo_path;
        const nextGithubRepo =
          patch.githubRepo !== undefined ? patch.githubRepo?.trim() || null : existing.github_repo;
        const nextWebsiteUrl =
          patch.websiteUrl !== undefined ? patch.websiteUrl?.trim() || null : (existing.website_url ?? null);
        const nextAccentColor =
          patch.accentColor !== undefined ? patch.accentColor?.trim() || null : (existing.accent_color ?? null);
        const nextGoogleFontUrl =
          patch.googleFontUrl !== undefined
            ? patch.googleFontUrl?.trim() || null
            : (existing.google_font_url ?? null);
        const nextClaudeUrl =
          patch.claudeProjectUrl !== undefined
            ? patch.claudeProjectUrl?.trim() || null
            : existing.claude_project_url;
        const nextFireUrl =
          patch.claudeFireUrl !== undefined
            ? patch.claudeFireUrl?.trim() || null
            : existing.claude_fire_url;

        await env.DB
          .prepare(
            'UPDATE workspaces SET name = ?, subtitle = ?, logo_url = ?, title_font = ?, repo_path = ?, github_repo = ?, website_url = ?, accent_color = ?, google_font_url = ?, claude_project_url = ?, claude_fire_url = ? WHERE slug = ?',
          )
          .bind(
            nextName,
            nextSubtitle,
            nextLogo,
            nextFont,
            nextRepoPath,
            nextGithubRepo,
            nextWebsiteUrl,
            nextAccentColor,
            nextGoogleFontUrl,
            nextClaudeUrl,
            nextFireUrl,
            slug,
          )
          .run();

        let savedEmailSettings = await getWorkspaceEmailSettings(env.DB, slug);
        if (validatedEmails !== undefined || patch.emailAutoNotify !== undefined) {
          savedEmailSettings = await saveWorkspaceEmailSettings(
            env.DB,
            slug,
            validatedEmails ?? savedEmailSettings.emails,
            patch.emailAutoNotify,
          );
        }

        const updatedRow = await env.DB
          .prepare(
            'SELECT slug, name, subtitle, logo_url, title_font, repo_path, github_repo, website_url, accent_color, google_font_url, claude_project_url, claude_fire_url FROM workspaces WHERE slug = ?',
          )
          .bind(slug)
          .first<WorkspaceRow>();
        const workspace: Workspace = {
          ...(updatedRow ? mapWorkspace(updatedRow) : { slug, name: nextName }),
          contactEmails: savedEmailSettings.emails,
          emailAutoNotify: savedEmailSettings.autoNotify,
        };
        return jsonResponse({ workspace }, 200, origin);
      }

      // DELETE /api/workspaces/:slug
      if (wsMatch && request.method === 'DELETE') {
        const slug = decodeURIComponent(wsMatch[1]).toLowerCase();
        await deleteWorkspaceEmailSettings(env.DB, slug);
        await env.DB.prepare('DELETE FROM items WHERE workspace_slug = ?').bind(slug).run();
        await env.DB.prepare('DELETE FROM workspaces WHERE slug = ?').bind(slug).run();
        return jsonResponse({ deleted: true }, 200, origin);
      }

      // Per-client MCP link for that client's Claude project: /mcp/c/<slug>/<key>
      const clientMcpMatch = url.pathname.match(/^\/mcp\/c\/([a-z0-9-]+)\/([^/]+)$/);
      if (clientMcpMatch) {
        const slug = clientMcpMatch[1];
        const ws = await env.DB
          .prepare('SELECT name, mcp_key FROM workspaces WHERE slug = ?')
          .bind(slug)
          .first<{ name: string; mcp_key?: string | null }>();
        if (!ws) {
          return new Response('Not found', { status: 404 });
        }
        const envKey = (env as unknown as Record<string, unknown>)[mcpKeySecretName(slug)];
        const expected =
          typeof envKey === 'string' && envKey.trim().length >= 32
            ? envKey.trim()
            : (ws.mcp_key?.trim() ?? '');
        // Unknown client, unset key, short key, or wrong key all look the same.
        if (
          expected.length < 32 ||
          !keysMatch(decodeURIComponent(clientMcpMatch[2]), expected)
        ) {
          return new Response('Not found', { status: 404 });
        }
        const ownItem = async (id: string) => {
          const item = id ? await getItemById(env.DB, id) : null;
          return item && item.workspaceSlug === slug ? item : null;
        };
        return handleClientMcpRequest(request, ws.name, {
          listItems: async (status) => (await listQueueFromDb(env.DB, slug, status)).items,
          getItem: ownItem,
          updateStatus: async (id, status) =>
            (await ownItem(id))
              ? patchItemInDb(
                  env.DB,
                  id,
                  { status },
                  undefined,
                  {
                    actor: 'agent',
                    detail: 'Updated by Claude',
                  },
                  { env, ctx, baseUrl: url.origin },
                )
              : null,
          addBuilderNote: async (id, body) => {
            if (!(await ownItem(id))) return null;
            const res = await addNoteInDb(env.DB, id, { author: 'builder', body });
            if (res) {
              scheduleBackground(
                ctx,
                maybeSendAutoClientEmail(env.DB, env, {
                  trigger: 'builder_note',
                  item: res.item,
                  note: res.note,
                  baseUrl: url.origin,
                  actor: 'agent',
                }),
              );
            }
            return res?.item ?? null;
          },
        });
      }

      // Live MCP endpoint for Antigravity & Claude Code
      if (url.pathname === '/mcp' && request.method === 'POST') {
        const mcpRes = await handleMcpRequest(request, {
          listQueue: (ws, status) => listQueueFromDb(env.DB, ws, status),
          updateItemStatus: (id, status) =>
            patchItemInDb(
              env.DB,
              id,
              { status },
              undefined,
              {
                actor: 'agent',
                detail: 'Updated via MCP',
              },
              { env, ctx, baseUrl: url.origin },
            ),
          addBuilderNote: async (itemId, body, authorName) => {
            const res = await addNoteInDb(env.DB, itemId, {
              author: 'builder',
              authorName,
              body,
            });
            if (res) {
              scheduleBackground(
                ctx,
                maybeSendAutoClientEmail(env.DB, env, {
                  trigger: 'builder_note',
                  item: res.item,
                  note: res.note,
                  baseUrl: url.origin,
                  actor: 'agent',
                }),
              );
            }
            return res?.item ?? null;
          },
        });
        const headers = new Headers(mcpRes.headers);
        Object.entries(corsHeaders(origin)).forEach(([k, v]) => headers.set(k, v));
        return new Response(mcpRes.body, { status: mcpRes.status, headers });
      }

      // GET /api/dispatches?status=pending
      if (url.pathname === '/api/dispatches' && request.method === 'GET') {
        const statusFilter = url.searchParams.get('status')?.trim();
        const rows = statusFilter
          ? await env.DB
              .prepare('SELECT * FROM agent_dispatches WHERE status = ? ORDER BY created_at ASC LIMIT 50')
              .bind(statusFilter)
              .all<DispatchRow>()
          : await env.DB
              .prepare('SELECT * FROM agent_dispatches ORDER BY created_at DESC LIMIT 50')
              .all<DispatchRow>();
        return jsonResponse(
          { dispatches: (rows.results ?? []).map(mapDispatch) },
          200,
          origin,
        );
      }

      // POST /api/dispatches (Queue for Local Bridge OR fire 24/7 Cloud GitHub Issue/@claude)
      if (url.pathname === '/api/dispatches' && request.method === 'POST') {
        const body = (await request.json()) as {
          itemId?: string;
          agent?: DispatchAgent;
          prompt?: string;
        };
        const itemId = (body.itemId || '').trim();
        const agent: DispatchAgent =
          body.agent === 'claude_cloud' ||
          body.agent === 'claude_local' ||
          body.agent === 'claude_project'
            ? body.agent
            : 'antigravity';
        if (!itemId) {
          return jsonResponse({ error: 'itemId is required' }, 400, origin);
        }

        const item = await getItemById(env.DB, itemId);
        if (!item) {
          return jsonResponse({ error: 'Item not found' }, 404, origin);
        }

        const wsRow = await env.DB
          .prepare(
            'SELECT slug, name, subtitle, logo_url, title_font, repo_path, github_repo, claude_project_url, claude_fire_url, claude_fire_token FROM workspaces WHERE slug = ?',
          )
          .bind(item.workspaceSlug)
          .first<WorkspaceRow & { claude_fire_token?: string | null }>();

        // For claude_project the text is always built server-side from the stored task,
        // never taken from the request body.
        const promptText =
          agent === 'claude_project'
            ? buildClaudeCodePrompt(item, wsRow ? mapWorkspace(wsRow) : undefined)
            : (body.prompt || item.title).trim();
        const now = new Date().toISOString();
        const dispatchId = `disp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

        let status: DispatchStatus = 'pending';
        let externalUrl: string | null = null;
        let errorMsg: string | null = null;
        let needsGithubToken = false;

        // Cloud 24/7 execution: create a GitHub Issue mentioning @claude on the client's bound repo
        if (agent === 'claude_cloud') {
          const repo = wsRow?.github_repo?.trim();
          const ghToken = env.GITHUB_TOKEN?.trim();

          if (!repo) {
            status = 'failed';
            errorMsg = 'No GitHub Repo configured for this client. Set it in Manage Clients.';
          } else if (!ghToken) {
            status = 'pending';
            needsGithubToken = true;
            errorMsg =
              'Saved to queue. Run `npx wrangler secret put GITHUB_TOKEN` to auto-create GitHub @claude Issues 24/7.';
          } else {
            const issueBody = `@claude\n\n${promptText}\n\n---\n*Dispatched from [The Queue](https://the-queue.mikebianchini.workers.dev/admin)*`;
            const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${ghToken}`,
                Accept: 'application/vnd.github+json',
                'Content-Type': 'application/json',
                'User-Agent': 'the-queue-worker',
              },
              body: JSON.stringify({
                title: `[The Queue] ${item.title}`,
                body: issueBody,
              }),
            });

            if (ghRes.ok) {
              const issue = (await ghRes.json()) as { html_url?: string };
              status = 'dispatched';
              externalUrl = issue.html_url ?? null;
            } else {
              status = 'failed';
              const errText = await ghRes.text();
              errorMsg = `GitHub API ${ghRes.status}: ${errText.slice(0, 180)}`;
            }
          }
        }

        // Send to the client's own Claude project: fire the project's scheduled task API trigger
        if (agent === 'claude_project') {
          const fireUrl = wsRow?.claude_fire_url?.trim();
          const tokenName = fireTokenSecretName(item.workspaceSlug);
          const envToken = (env as unknown as Record<string, unknown>)[tokenName];
          const token = sanitizeFireToken(
            typeof envToken === 'string' && envToken.trim()
              ? envToken
              : wsRow?.claude_fire_token,
          );
          const active = await env.DB
            .prepare(
              "SELECT external_url FROM agent_dispatches WHERE item_id = ? AND agent = 'claude_project' AND status = 'dispatched' LIMIT 1",
            )
            .bind(item.id)
            .first<{ external_url: string | null }>();

          if (active) {
            return jsonResponse(
              {
                error: 'Already sent to the Claude project',
                existingUrl: active.external_url,
              },
              409,
              origin,
            );
          }
          if (!fireUrl || !isClaudeFireUrl(fireUrl)) {
            status = 'failed';
            errorMsg = 'No valid Claude Fire URL for this client. Add it in Clients → Claude.';
          } else if (!token) {
            status = 'failed';
            errorMsg = 'Missing Claude Fire Token. Paste it in Clients → Claude.';
          } else {
            const fireRes = await fetch(fireUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${token}`,
                'anthropic-beta': CLAUDE_FIRE_BETA,
                'anthropic-version': '2023-06-01',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ text: promptText }),
            });
            if (fireRes.ok) {
              const fired = (await fireRes.json()) as { claude_code_session_url?: string };
              status = 'dispatched';
              externalUrl = fired.claude_code_session_url ?? null;
            } else {
              status = 'failed';
              const errText = await fireRes.text();
              errorMsg = `Claude API ${fireRes.status}: ${errText.slice(0, 180)}`;
            }
          }
        }

        await env.DB
          .prepare(
            `INSERT INTO agent_dispatches
              (id, item_id, workspace_slug, agent, status, target_repo, target_path, prompt, external_url, error, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            dispatchId,
            item.id,
            item.workspaceSlug,
            agent,
            status,
            wsRow?.github_repo ?? null,
            wsRow?.repo_path ?? null,
            promptText,
            externalUrl,
            errorMsg,
            now,
            now,
          )
          .run();

        // Automatically move task to Building Now when dispatched and log timeline event
        if (status !== 'failed') {
          const dispatchDetail =
            agent === 'claude_project' ? 'Sent to Claude' : 'Dispatched to agent';
          if (item.status !== 'building') {
            await patchItemInDb(
              env.DB,
              item.id,
              { status: 'building' },
              undefined,
              {
                actor: 'builder',
                detail: dispatchDetail,
              },
              { env, ctx, baseUrl: url.origin },
            );
          } else {
            await recordTaskEvent(env.DB, {
              itemId: item.id,
              type: 'dispatched',
              fromStatus: item.status,
              toStatus: item.status,
              actor: 'builder',
              detail: dispatchDetail,
              createdAt: now,
            });
          }
        }

        const createdRow = await env.DB
          .prepare('SELECT * FROM agent_dispatches WHERE id = ?')
          .bind(dispatchId)
          .first<DispatchRow>();

        return jsonResponse(
          {
            dispatch: createdRow ? mapDispatch(createdRow) : null,
            needsGithubToken,
          },
          201,
          origin,
        );
      }

      // PATCH /api/dispatches/:id (Bridge updates status after spawning Antigravity/Claude chat)
      const dispMatch = url.pathname.match(/^\/api\/dispatches\/([^/]+)$/);
      if (dispMatch && request.method === 'PATCH') {
        const id = decodeURIComponent(dispMatch[1]);
        const patch = (await request.json()) as {
          status?: DispatchStatus;
          externalUrl?: string | null;
          error?: string | null;
        };
        const now = new Date().toISOString();
        await env.DB
          .prepare(
            `UPDATE agent_dispatches
             SET status = COALESCE(?, status),
                 external_url = COALESCE(?, external_url),
                 error = COALESCE(?, error),
                 updated_at = ?
             WHERE id = ?`,
          )
          .bind(
            patch.status ?? null,
            patch.externalUrl ?? null,
            patch.error ?? null,
            now,
            id,
          )
          .run();
        const updated = await env.DB
          .prepare('SELECT * FROM agent_dispatches WHERE id = ?')
          .bind(id)
          .first<DispatchRow>();
        return jsonResponse(
          { dispatch: updated ? mapDispatch(updated) : null },
          200,
          origin,
        );
      }

      // POST /api/suggest-title (Offer updated 4-8 word title when notes change)
      if (url.pathname === '/api/suggest-title' && request.method === 'POST') {
        const body = (await request.json()) as {
          currentTitle?: string;
          notesText?: string;
          description?: string;
        };
        const currentTitle = (body.currentTitle || '').trim();
        const notesText = (body.notesText || '').trim();
        if (!currentTitle || !notesText) {
          return jsonResponse({ suggestedTitle: null }, 200, origin);
        }
        const suggestedTitle = await suggestUpdatedTitle(
          currentTitle,
          notesText,
          body.description || '',
          env.GEMINI_API_KEY,
        );
        return jsonResponse({ suggestedTitle }, 200, origin);
      }

      // GET /api/items?w=<slug>
      if (url.pathname === '/api/items' && request.method === 'GET') {
        const workspace = url.searchParams.get('w')?.trim().toLowerCase() || undefined;
        const payload = await listQueueFromDb(env.DB, workspace);
        return jsonResponse(payload, 200, origin);
      }

      // POST /api/items (Direct New Task OR Smart AI Intake)
      if (url.pathname === '/api/items' && request.method === 'POST') {
        const body = (await request.json()) as {
          direct?: boolean;
          workspaceSlug?: string;
          title?: string;
          description?: string;
          notesText?: string | null;
          notesImages?: string[];
          status?: ItemStatus;
          category?: ItemCategory;
          rawInput?: string;
          screenshotUrl?: string | null;
        };
        const workspaceSlug = (body.workspaceSlug || 'gfuchselite').trim().toLowerCase();

        // Direct Admin New Task creation (auto-creates a crisp title from the task name via Gemini)
        if (body.direct && body.title?.trim()) {
          const rawTitleInput = body.title.trim();
          const notesText = body.notesText?.trim() || null;
          const generated = await generateTitleFromTaskInput(
            rawTitleInput,
            notesText,
            env.GEMINI_API_KEY,
          );
          const title = generated.title;
          const description =
            (body.description || '').trim() ||
            (notesText
              ? await summarizeTaskDescription(
                  {
                    title,
                    rawInput: rawTitleInput,
                    notesText,
                    comments: [],
                  },
                  env.GEMINI_API_KEY,
                )
              : generated.description);
          const notesImages = Array.isArray(body.notesImages)
            ? body.notesImages.filter((u): u is string => typeof u === 'string' && u.length > 0)
            : [];
          const allowedStatuses: ItemStatus[] = ['later', 'building', 'on_hold', 'future', 'done'];
          const status: ItemStatus =
            body.status && allowedStatuses.includes(body.status) ? body.status : 'later';
          const allowedCategories: ItemCategory[] = ['bug', 'tweak', 'feature'];
          const category: ItemCategory =
            body.category && allowedCategories.includes(body.category)
              ? body.category
              : 'feature';

          const existing = await listQueueFromDb(env.DB, workspaceSlug);
          const minOrder = existing.items.reduce(
            (min, i) => Math.min(min, i.sortOrder ?? 0),
            0,
          );
          const now = new Date().toISOString();
          const item: QueueItem = {
            id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            workspaceSlug,
            title,
            description,
            rawInput: notesText || description || title,
            status,
            starred: false,
            sortOrder: minOrder - 1,
            category,
            scopeStatus: 'included',
            quoteAmount: null,
            screenshotUrl: body.screenshotUrl ?? null,
            screenshotReactions: [],
            notesText,
            notesImages,
            notes: [],
            createdAt: now,
            updatedAt: now,
            completedAt: status === 'done' ? now : null,
          };

          await env.DB
            .prepare(
              `INSERT INTO items
                (id, workspace_slug, title, description, raw_input, status, starred, sort_order, category, scope_status, quote_amount, screenshot_url, notes_text, notes_images_json, created_at, updated_at, completed_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              item.id,
              item.workspaceSlug,
              item.title,
              item.description,
              item.rawInput,
              item.status,
              0,
              item.sortOrder,
              item.category,
              item.scopeStatus,
              item.quoteAmount,
              item.screenshotUrl,
              item.notesText ?? null,
              JSON.stringify(item.notesImages ?? []),
              item.createdAt,
              item.updatedAt,
              item.completedAt,
            )
            .run();

          const createdEvent = await recordTaskEvent(env.DB, {
            itemId: item.id,
            type: 'created',
            fromStatus: null,
            toStatus: item.status,
            actor: 'builder',
            detail: null,
            createdAt: now,
          });
          item.startedAt = item.status === 'building' ? now : null;
          item.events = [createdEvent];

          return jsonResponse(
            { created: [item], skippedDuplicates: 0, mode: 'direct' },
            201,
            origin,
          );
        }

        const rawInput = (body.rawInput || '').trim();
        if (!rawInput) {
          return jsonResponse({ error: 'rawInput or title is required' }, 400, origin);
        }

        const existing = await listQueueFromDb(env.DB, workspaceSlug);
        const existingOpen = existing.items.filter((i) => i.status !== 'done');
        const analysis = await analyzeWorkerIntake(rawInput, existingOpen, env.GEMINI_API_KEY);
        const now = new Date().toISOString();

        const minOrder = existingOpen.reduce(
          (min, i) => Math.min(min, i.sortOrder ?? 0),
          0,
        );

        const created: QueueItem[] = [];
        for (let idx = 0; idx < analysis.items.length; idx++) {
          const draft = analysis.items[idx];
          const item: QueueItem = {
            id: `item-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
            workspaceSlug,
            title: draft.title,
            description: draft.description,
            rawInput,
            status: 'later',
            starred: false,
            sortOrder: minOrder - analysis.items.length + idx,
            category: draft.category,
            scopeStatus: 'included',
            quoteAmount: null,
            screenshotUrl: body.screenshotUrl ?? null,
            notes: [],
            createdAt: now,
            updatedAt: now,
            startedAt: null,
            completedAt: null,
            events: [],
          };

          await env.DB
            .prepare(
              `INSERT INTO items
                (id, workspace_slug, title, description, raw_input, status, starred, sort_order, category, scope_status, quote_amount, screenshot_url, created_at, updated_at, completed_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .bind(
              item.id,
              item.workspaceSlug,
              item.title,
              item.description,
              item.rawInput,
              item.status,
              0,
              item.sortOrder,
              item.category,
              item.scopeStatus,
              null,
              item.screenshotUrl,
              item.createdAt,
              item.updatedAt,
              null,
            )
            .run();

          const createdEvent = await recordTaskEvent(env.DB, {
            itemId: item.id,
            type: 'created',
            fromStatus: null,
            toStatus: 'later',
            actor: 'client',
            detail: null,
            createdAt: now,
          });
          item.events = [createdEvent];

          created.push(item);
        }

        if (created.length > 0) {
          const wsName =
            existing.workspaces.find((w) => w.slug === workspaceSlug)?.name ??
            workspaceSlug;
          const first = created[0];
          const hasPhoto = Boolean(body.screenshotUrl);
          const title =
            created.length === 1
              ? `New task · ${wsName}`
              : `${created.length} new tasks · ${wsName}`;
          const messageBody =
            created.length === 1
              ? `${first.title}${first.description && first.description !== first.title ? ` — ${first.description}` : ''}${hasPhoto ? ' 📷' : ''}`
              : created
                  .slice(0, 3)
                  .map((i) => i.title)
                  .join(' · ') + (created.length > 3 ? ` +${created.length - 3} more` : '');

          scheduleBackground(
            ctx,
            notifyBuilders(env.DB, env, 'new_task', {
              title,
              body: messageBody,
              url: `/admin?w=${encodeURIComponent(workspaceSlug)}&item=${encodeURIComponent(first.id)}`,
              tag: `task-${first.id}`,
              itemId: first.id,
              workspaceSlug,
              badge: created.length,
            }),
          );
        }

        return jsonResponse(
          {
            created,
            skippedDuplicates: analysis.skippedDuplicates,
            mode: analysis.mode,
          },
          201,
          origin,
        );
      }

      // POST /api/items/reorder
      if (url.pathname === '/api/items/reorder' && request.method === 'POST') {
        const body = (await request.json()) as {
          workspaceSlug?: string;
          orderedIds?: string[];
        };
        const workspaceSlug = (body.workspaceSlug || 'gfuchselite').trim().toLowerCase();
        if (!Array.isArray(body.orderedIds)) {
          return jsonResponse({ error: 'orderedIds array is required' }, 400, origin);
        }

        const now = new Date().toISOString();
        for (let idx = 0; idx < body.orderedIds.length; idx++) {
          await env.DB
            .prepare('UPDATE items SET sort_order = ?, updated_at = ? WHERE id = ? AND workspace_slug = ?')
            .bind(idx, now, body.orderedIds[idx], workspaceSlug)
            .run();
        }
        const updated = await listQueueFromDb(env.DB, workspaceSlug);
        return jsonResponse({ items: updated.items }, 200, origin);
      }

      // POST /api/items/:id/screenshot-reactions (Toggle emoji reaction on a task's main screenshot)
      const screenshotReactionMatch = url.pathname.match(
        /^\/api\/items\/([^/]+)\/screenshot-reactions$/,
      );
      if (screenshotReactionMatch && request.method === 'POST') {
        const itemId = decodeURIComponent(screenshotReactionMatch[1]);
        const body = (await request.json()) as {
          emoji?: string;
          author?: NoteAuthor;
        };
        const emoji = (body.emoji || '').trim();
        const author: NoteAuthor = body.author === 'builder' ? 'builder' : 'client';
        if (!emoji) {
          return jsonResponse({ error: 'emoji is required' }, 400, origin);
        }

        const existingRow = await env.DB
          .prepare('SELECT screenshot_reactions_json FROM items WHERE id = ?')
          .bind(itemId)
          .first<{ screenshot_reactions_json?: string | null }>();
        if (!existingRow) {
          return jsonResponse({ error: 'Item not found' }, 404, origin);
        }

        const current = parseReactions(existingRow.screenshot_reactions_json);
        const idx = current.findIndex((r) => r.emoji === emoji && r.author === author);
        const next =
          idx >= 0
            ? [...current.slice(0, idx), ...current.slice(idx + 1)]
            : [...current, { emoji, author }];

        await env.DB
          .prepare('UPDATE items SET screenshot_reactions_json = ?, updated_at = ? WHERE id = ?')
          .bind(JSON.stringify(next), new Date().toISOString(), itemId)
          .run();

        const updated = await getItemById(env.DB, itemId);
        return jsonResponse({ item: updated }, 200, origin);
      }

      // POST /api/items/:id/notes/:noteId/reactions (Toggle emoji reaction on a note)
      const noteReactionMatch = url.pathname.match(
        /^\/api\/items\/([^/]+)\/notes\/([^/]+)\/reactions$/,
      );
      if (noteReactionMatch && request.method === 'POST') {
        const itemId = decodeURIComponent(noteReactionMatch[1]);
        const noteId = decodeURIComponent(noteReactionMatch[2]);
        const body = (await request.json()) as {
          emoji?: string;
          author?: NoteAuthor;
        };
        const emoji = (body.emoji || '').trim();
        const author: NoteAuthor = body.author === 'builder' ? 'builder' : 'client';
        if (!emoji) {
          return jsonResponse({ error: 'emoji is required' }, 400, origin);
        }

        const existingNote = await env.DB
          .prepare('SELECT * FROM task_notes WHERE id = ? AND item_id = ?')
          .bind(noteId, itemId)
          .first<NoteRow>();
        if (!existingNote) {
          return jsonResponse({ error: 'Note not found' }, 404, origin);
        }

        const current = parseReactions(existingNote.reactions_json);
        const idx = current.findIndex((r) => r.emoji === emoji && r.author === author);
        const next =
          idx >= 0
            ? [...current.slice(0, idx), ...current.slice(idx + 1)]
            : [...current, { emoji, author }];

        await env.DB
          .prepare('UPDATE task_notes SET reactions_json = ? WHERE id = ? AND item_id = ?')
          .bind(JSON.stringify(next), noteId, itemId)
          .run();

        await env.DB
          .prepare('UPDATE items SET updated_at = ? WHERE id = ?')
          .bind(new Date().toISOString(), itemId)
          .run();

        const updated = await getItemById(env.DB, itemId);
        return jsonResponse({ item: updated }, 200, origin);
      }

      // DELETE /api/items/:id/notes/:noteId (Delete a conversation note)
      const singleNoteMatch = url.pathname.match(/^\/api\/items\/([^/]+)\/notes\/([^/]+)$/);
      if (singleNoteMatch && request.method === 'DELETE') {
        const itemId = decodeURIComponent(singleNoteMatch[1]);
        const noteId = decodeURIComponent(singleNoteMatch[2]);
        await env.DB
          .prepare('DELETE FROM task_notes WHERE id = ? AND item_id = ?')
          .bind(noteId, itemId)
          .run();
        const updated = await refreshItemDescriptionFromNotesAndComments(
          env.DB,
          itemId,
          env.GEMINI_API_KEY,
        );
        if (!updated) {
          return jsonResponse({ error: 'Item not found' }, 404, origin);
        }
        return jsonResponse({ item: updated }, 200, origin);
      }

      // PATCH /api/items/:id/notes/:noteId (Remove image from a note or edit body)
      if (singleNoteMatch && request.method === 'PATCH') {
        const itemId = decodeURIComponent(singleNoteMatch[1]);
        const noteId = decodeURIComponent(singleNoteMatch[2]);
        const patch = (await request.json()) as {
          body?: string;
          imageUrl?: string | null;
        };
        const existingNote = await env.DB
          .prepare('SELECT * FROM task_notes WHERE id = ? AND item_id = ?')
          .bind(noteId, itemId)
          .first<NoteRow>();
        if (!existingNote) {
          return jsonResponse({ error: 'Note not found' }, 404, origin);
        }

        const nextBody = patch.body !== undefined ? patch.body.trim() : existingNote.body;
        const nextImage = patch.imageUrl !== undefined ? patch.imageUrl : existingNote.image_url;

        if (!nextBody && !nextImage) {
          await env.DB
            .prepare('DELETE FROM task_notes WHERE id = ? AND item_id = ?')
            .bind(noteId, itemId)
            .run();
        } else {
          await env.DB
            .prepare('UPDATE task_notes SET body = ?, image_url = ? WHERE id = ? AND item_id = ?')
            .bind(nextBody, nextImage, noteId, itemId)
            .run();
        }

        await env.DB
          .prepare('UPDATE items SET updated_at = ? WHERE id = ?')
          .bind(new Date().toISOString(), itemId)
          .run();

        const updated = await getItemById(env.DB, itemId);
        return jsonResponse({ item: updated }, 200, origin);
      }

      // POST /api/items/:id/notes
      const notesMatch = url.pathname.match(/^\/api\/items\/([^/]+)\/notes$/);
      if (notesMatch && request.method === 'POST') {
        const id = decodeURIComponent(notesMatch[1]);
        const body = (await request.json()) as {
          author?: NoteAuthor;
          authorName?: string;
          body?: string;
          imageUrl?: string | null;
        };
        const text = (body.body || '').trim();
        const imageUrl = body.imageUrl ?? null;
        if (!text && !imageUrl) {
          return jsonResponse({ error: 'Note body or image is required' }, 400, origin);
        }

        const author: NoteAuthor = body.author === 'builder' ? 'builder' : 'client';
        const result = await addNoteInDb(env.DB, id, {
          author,
          authorName: body.authorName,
          body: text,
          imageUrl,
        });
        if (!result) {
          return jsonResponse({ error: 'Item not found' }, 404, origin);
        }
        if (author === 'client') {
          const wsRow = await env.DB
            .prepare('SELECT name FROM workspaces WHERE slug = ?')
            .bind(result.item.workspaceSlug)
            .first<{ name: string }>()
            .catch(() => null);
          const wsName = wsRow?.name || result.note.authorName || result.item.workspaceSlug;
          const commentPreview = text
            ? `${text}${imageUrl ? ' 📷' : ''}`
            : 'Sent an image 📷';
          scheduleBackground(
            ctx,
            notifyBuilders(env.DB, env, 'client_comment', {
              title: `New comment · ${wsName}`,
              body: `"${result.item.title}": ${commentPreview}`,
              url: `/admin?w=${encodeURIComponent(result.item.workspaceSlug)}&item=${encodeURIComponent(id)}`,
              tag: `note-${result.note.id}`,
              itemId: id,
              workspaceSlug: result.item.workspaceSlug,
              badge: 1,
            }),
          );
        }
        const refreshed = await refreshItemDescriptionFromNotesAndComments(
          env.DB,
          id,
          env.GEMINI_API_KEY,
        );
        if (author === 'builder') {
          scheduleBackground(
            ctx,
            maybeSendAutoClientEmail(env.DB, env, {
              trigger: 'builder_note',
              item: refreshed ?? result.item,
              note: result.note,
              baseUrl: url.origin,
              actor: 'builder',
            }),
          );
        }
        return jsonResponse(
          { item: refreshed ?? result.item, note: result.note },
          201,
          origin,
        );
      }

      // PATCH /api/items/:id
      const itemMatch = url.pathname.match(/^\/api\/items\/([^/]+)$/);
      if (itemMatch && request.method === 'PATCH') {
        const id = decodeURIComponent(itemMatch[1]);
        const patch = (await request.json()) as UpdateItemPatch;
        const updated = await patchItemInDb(
          env.DB,
          id,
          patch,
          env.GEMINI_API_KEY,
          undefined,
          { env, ctx, baseUrl: url.origin },
        );
        if (!updated) {
          return jsonResponse({ error: 'Item not found' }, 404, origin);
        }
        return jsonResponse({ item: updated }, 200, origin);
      }

      // DELETE /api/items/:id
      if (itemMatch && request.method === 'DELETE') {
        const id = decodeURIComponent(itemMatch[1]);
        await env.DB.prepare('DELETE FROM items WHERE id = ?').bind(id).run();
        return jsonResponse({ deleted: true }, 200, origin);
      }

      // Static PWA assets fallback
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }

      return jsonResponse({ error: 'Not found' }, 404, origin);
    } catch (err) {
      return jsonResponse(
        { error: err instanceof Error ? err.message : 'Internal server error' },
        500,
        origin,
      );
    }
  },
};
