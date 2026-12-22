import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import type { NoteAuthor, QueueItem, UpdateEmailConfigInput, UpdateItemPatch } from '../src/types/queue';
import { parseEmailList } from '../src/lib/emailDraft';
import { analyzeClientIntake } from './intake';
import {
  addItems,
  addNoteToItem,
  createWorkspace,
  deleteItem,
  deleteNoteFromItem,
  deleteWorkspace,
  ensureWorkspace,
  getLocalEmailSettings,
  getQueue,
  reorderItems,
  resetStore,
  saveLocalEmailConfig,
  toggleNoteReactionInItem,
  toggleScreenshotReactionInItem,
  updateItem,
  updateNoteInItem,
  updateWorkspace,
} from './store';

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}

async function readJsonBody<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf-8');
  return raw ? (JSON.parse(raw) as T) : ({} as T);
}

export function queueApiPlugin(): Plugin {
  return {
    name: 'the-queue-local-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://localhost');
        if (!url.pathname.startsWith('/api/')) {
          return next();
        }

        try {
          // POST /api/workspaces (Create client workspace)
          if (req.method === 'POST' && url.pathname === '/api/workspaces') {
            const body = await readJsonBody<{
              slug?: string;
              name?: string;
              subtitle?: string;
              logoUrl?: string | null;
              titleFont?: string | null;
              repoPath?: string | null;
              githubRepo?: string | null;
              contactEmails?: string[] | string;
              emailAutoNotify?: boolean;
            }>(req);
            const name = (body.name || '').trim();
            const rawSlug = (body.slug || name)
              .trim()
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '');
            if (!name || !rawSlug) {
              return sendJson(res, 400, { error: 'Workspace name and slug are required' });
            }
            let contactEmails: string[] | undefined;
            if (body.contactEmails !== undefined) {
              const parsed = parseEmailList(body.contactEmails);
              if (parsed.invalid.length > 0) {
                return sendJson(res, 400, {
                  error: `Invalid email address: ${parsed.invalid.join(', ')}`,
                });
              }
              contactEmails = parsed.valid;
            }
            const workspace = createWorkspace({
              slug: rawSlug,
              name,
              subtitle: body.subtitle,
              logoUrl: body.logoUrl,
              titleFont: body.titleFont,
              repoPath: body.repoPath,
              githubRepo: body.githubRepo,
              contactEmails,
              emailAutoNotify: body.emailAutoNotify,
            });
            return sendJson(res, 201, { workspace });
          }

          // PATCH /api/workspaces/:slug
          const wsMatch = url.pathname.match(/^\/api\/workspaces\/([^/]+)$/);
          if (wsMatch && req.method === 'PATCH') {
            const slug = decodeURIComponent(wsMatch[1]).toLowerCase();
            const patch = await readJsonBody<{
              name?: string;
              subtitle?: string;
              logoUrl?: string | null;
              titleFont?: string | null;
              contactEmails?: string[] | string;
              emailAutoNotify?: boolean;
            }>(req);
            let contactEmails: string[] | undefined;
            if (patch.contactEmails !== undefined) {
              const parsed = parseEmailList(patch.contactEmails);
              if (parsed.invalid.length > 0) {
                return sendJson(res, 400, {
                  error: `Invalid email address: ${parsed.invalid.join(', ')}`,
                });
              }
              contactEmails = parsed.valid;
            }
            const workspace = updateWorkspace(slug, {
              ...patch,
              contactEmails,
            });
            if (!workspace) {
              return sendJson(res, 404, { error: 'Workspace not found' });
            }
            return sendJson(res, 200, { workspace });
          }

          // DELETE /api/workspaces/:slug
          if (wsMatch && req.method === 'DELETE') {
            const slug = decodeURIComponent(wsMatch[1]).toLowerCase();
            const removed = deleteWorkspace(slug);
            if (!removed) {
              return sendJson(res, 404, { error: 'Workspace not found' });
            }
            return sendJson(res, 200, { deleted: true });
          }

          // POST /api/suggest-title
          if (req.method === 'POST' && url.pathname === '/api/suggest-title') {
            const body = await readJsonBody<{
              currentTitle?: string;
              notesText?: string;
            }>(req);
            const firstLine = (body.notesText || '')
              .split(/\n+/)
              .map((l) => l.replace(/^[-•*\d.)\s]+/, '').trim())
              .find((l) => l.length >= 10);
            const candidate = firstLine
              ? (firstLine.split(/[.!?]/)[0] || firstLine).trim().slice(0, 64)
              : null;
            const suggestedTitle =
              candidate &&
              candidate.toLowerCase() !== (body.currentTitle || '').trim().toLowerCase()
                ? candidate.charAt(0).toUpperCase() + candidate.slice(1)
                : null;
            return sendJson(res, 200, { suggestedTitle });
          }

          // GET /api/items?w=<workspaceSlug>
          if (req.method === 'GET' && url.pathname === '/api/items') {
            const workspace = url.searchParams.get('w') ?? undefined;
            if (workspace) {
              ensureWorkspace(workspace);
            }
            return sendJson(res, 200, getQueue(workspace));
          }

          // POST /api/items (Direct New Task OR Smart AI Intake)
          if (req.method === 'POST' && url.pathname === '/api/items') {
            const body = await readJsonBody<{
              direct?: boolean;
              workspaceSlug?: string;
              title?: string;
              description?: string;
              notesText?: string | null;
              notesImages?: string[];
              status?: QueueItem['status'];
              category?: QueueItem['category'];
              rawInput?: string;
              screenshotUrl?: string | null;
            }>(req);

            const workspaceSlug = (body.workspaceSlug || 'gfuchselite').trim().toLowerCase();

            if (body.direct && body.title?.trim()) {
              ensureWorkspace(workspaceSlug);
              const existing = getQueue(workspaceSlug).items;
              const minOrder = existing.reduce((min, i) => Math.min(min, i.sortOrder ?? 0), 0);
              const now = new Date().toISOString();
              const title = body.title.trim();
              const description = (body.description || '').trim();
              const notesText = body.notesText?.trim() || null;
              const notesImages = Array.isArray(body.notesImages) ? body.notesImages : [];
              const status = body.status ?? 'later';
              const item: QueueItem = {
                id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                workspaceSlug,
                title,
                description,
                rawInput: notesText || description || title,
                status,
                starred: false,
                sortOrder: minOrder - 1,
                category: body.category ?? 'feature',
                scopeStatus: 'included',
                quoteAmount: null,
                screenshotUrl: body.screenshotUrl ?? null,
                screenshotReactions: [],
                notesText,
                notesImages,
                notes: [],
                createdAt: now,
                updatedAt: now,
                startedAt: status === 'building' ? now : null,
                completedAt: status === 'done' ? now : null,
                events: [
                  {
                    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    type: 'created',
                    fromStatus: null,
                    toStatus: status,
                    actor: 'builder',
                    detail: null,
                    createdAt: now,
                  },
                ],
              };
              addItems([item]);
              return sendJson(res, 201, { created: [item], skippedDuplicates: 0, mode: 'direct' });
            }

            const rawInput = (body.rawInput || '').trim();
            if (!rawInput) {
              return sendJson(res, 400, { error: 'rawInput or title is required' });
            }

            ensureWorkspace(workspaceSlug);
            const existingOpen = getQueue(workspaceSlug).items.filter(
              (item) => item.status !== 'done',
            );

            const analysis = await analyzeClientIntake(rawInput, existingOpen);
            const now = new Date().toISOString();

            const minOrder = existingOpen.reduce(
              (min, i) => Math.min(min, i.sortOrder ?? 0),
              0,
            );

            const created: QueueItem[] = analysis.items.map((draft, index) => ({
              id: `item-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
              workspaceSlug,
              title: draft.title,
              description: draft.description,
              rawInput,
              status: 'later',
              starred: false,
              sortOrder: minOrder - analysis.items.length + index,
              category: draft.category,
              scopeStatus: 'included',
              quoteAmount: null,
              screenshotUrl: body.screenshotUrl ?? null,
              notes: [],
              createdAt: now,
              updatedAt: now,
              startedAt: null,
              completedAt: null,
              events: [
                {
                  id: `evt-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 7)}`,
                  type: 'created',
                  fromStatus: null,
                  toStatus: 'later',
                  actor: 'client',
                  detail: null,
                  createdAt: now,
                },
              ],
            }));

            if (created.length > 0) {
              addItems(created);
            }

            return sendJson(res, 201, {
              created,
              skippedDuplicates: analysis.skippedDuplicates,
              mode: analysis.mode,
            });
          }

          // POST /api/items/reorder (Persist drag-to-reorder priority)
          if (req.method === 'POST' && url.pathname === '/api/items/reorder') {
            const body = await readJsonBody<{
              workspaceSlug?: string;
              orderedIds?: string[];
            }>(req);
            const workspaceSlug = (body.workspaceSlug || 'gfuchselite').trim().toLowerCase();
            if (!Array.isArray(body.orderedIds)) {
              return sendJson(res, 400, { error: 'orderedIds array is required' });
            }
            const items = reorderItems(workspaceSlug, body.orderedIds);
            return sendJson(res, 200, { items });
          }

          // POST /api/items/:id/screenshot-reactions
          const screenshotReactionMatch = url.pathname.match(
            /^\/api\/items\/([^/]+)\/screenshot-reactions$/,
          );
          if (screenshotReactionMatch && req.method === 'POST') {
            const itemId = decodeURIComponent(screenshotReactionMatch[1]);
            const body = await readJsonBody<{ emoji?: string; author?: NoteAuthor }>(req);
            const emoji = (body.emoji || '').trim();
            const author: NoteAuthor = body.author === 'builder' ? 'builder' : 'client';
            if (!emoji) return sendJson(res, 400, { error: 'emoji is required' });
            const updated = toggleScreenshotReactionInItem(itemId, emoji, author);
            if (!updated) return sendJson(res, 404, { error: 'Item not found' });
            return sendJson(res, 200, { item: updated });
          }

          // POST /api/items/:id/notes/:noteId/reactions
          const noteReactionMatch = url.pathname.match(
            /^\/api\/items\/([^/]+)\/notes\/([^/]+)\/reactions$/,
          );
          if (noteReactionMatch && req.method === 'POST') {
            const itemId = decodeURIComponent(noteReactionMatch[1]);
            const noteId = decodeURIComponent(noteReactionMatch[2]);
            const body = await readJsonBody<{ emoji?: string; author?: NoteAuthor }>(req);
            const emoji = (body.emoji || '').trim();
            const author: NoteAuthor = body.author === 'builder' ? 'builder' : 'client';
            if (!emoji) return sendJson(res, 400, { error: 'emoji is required' });
            const updated = toggleNoteReactionInItem(itemId, noteId, emoji, author);
            if (!updated) return sendJson(res, 404, { error: 'Item not found' });
            return sendJson(res, 200, { item: updated });
          }

          // DELETE /api/items/:id/notes/:noteId
          const singleNoteMatch = url.pathname.match(/^\/api\/items\/([^/]+)\/notes\/([^/]+)$/);
          if (singleNoteMatch && req.method === 'DELETE') {
            const itemId = decodeURIComponent(singleNoteMatch[1]);
            const noteId = decodeURIComponent(singleNoteMatch[2]);
            const updated = deleteNoteFromItem(itemId, noteId);
            if (!updated) return sendJson(res, 404, { error: 'Item not found' });
            return sendJson(res, 200, { item: updated });
          }

          // PATCH /api/items/:id/notes/:noteId
          if (singleNoteMatch && req.method === 'PATCH') {
            const itemId = decodeURIComponent(singleNoteMatch[1]);
            const noteId = decodeURIComponent(singleNoteMatch[2]);
            const patch = await readJsonBody<{ body?: string; imageUrl?: string | null }>(req);
            const updated = updateNoteInItem(itemId, noteId, patch);
            if (!updated) return sendJson(res, 404, { error: 'Item not found' });
            return sendJson(res, 200, { item: updated });
          }

          // POST /api/items/:id/notes (Conversational task note)
          const notesMatch = url.pathname.match(/^\/api\/items\/([^/]+)\/notes$/);
          if (notesMatch && req.method === 'POST') {
            const id = decodeURIComponent(notesMatch[1]);
            const body = await readJsonBody<{
              author?: NoteAuthor;
              authorName?: string;
              body?: string;
              imageUrl?: string | null;
            }>(req);

            const text = (body.body || '').trim();
            const imageUrl = body.imageUrl ?? null;
            if (!text && !imageUrl) {
              return sendJson(res, 400, { error: 'Note body or image is required' });
            }

            const author: NoteAuthor = body.author === 'builder' ? 'builder' : 'client';
            const result = addNoteToItem(id, {
              author,
              authorName: body.authorName,
              body: text,
              imageUrl,
            });
            if (!result) {
              return sendJson(res, 404, { error: 'Item not found' });
            }
            return sendJson(res, 201, result);
          }

          // PATCH /api/items/:id
          const itemMatch = url.pathname.match(/^\/api\/items\/([^/]+)$/);
          if (itemMatch && req.method === 'PATCH') {
            const id = decodeURIComponent(itemMatch[1]);
            const patch = await readJsonBody<UpdateItemPatch>(req);
            const updated = updateItem(id, patch);
            if (!updated) {
              return sendJson(res, 404, { error: 'Item not found' });
            }
            return sendJson(res, 200, { item: updated });
          }

          // DELETE /api/items/:id
          if (itemMatch && req.method === 'DELETE') {
            const id = decodeURIComponent(itemMatch[1]);
            const removed = deleteItem(id);
            if (!removed) {
              return sendJson(res, 404, { error: 'Item not found' });
            }
            return sendJson(res, 200, { deleted: true });
          }

          // /api/push/* local dev stubs (real Web Push runs on the deployed HTTPS Worker)
          if (req.method === 'GET' && url.pathname === '/api/push/public-key') {
            return sendJson(res, 200, { publicKey: null, localDev: true });
          }

          if (req.method === 'GET' && url.pathname === '/api/push/status') {
            return sendJson(res, 200, {
              subscribed: false,
              subscriptionCount: 0,
              notifyNewTasks: true,
              notifyClientComments: true,
              localDev: true,
            });
          }

          if (req.method === 'POST' && url.pathname === '/api/push/subscribe') {
            const body = await readJsonBody<{
              notifyNewTasks?: boolean;
              notifyClientComments?: boolean;
            }>(req);
            return sendJson(res, 200, {
              subscribed: false,
              subscriptionCount: 0,
              notifyNewTasks: body.notifyNewTasks ?? true,
              notifyClientComments: body.notifyClientComments ?? true,
              localDev: true,
            });
          }

          if (req.method === 'POST' && url.pathname === '/api/push/unsubscribe') {
            return sendJson(res, 200, {
              subscribed: false,
              subscriptionCount: 0,
              notifyNewTasks: true,
              notifyClientComments: true,
              localDev: true,
            });
          }

          if (req.method === 'POST' && url.pathname === '/api/push/test') {
            return sendJson(res, 200, {
              sent: 0,
              failed: 0,
              pruned: 0,
              errors: ['Web Push sends from the deployed HTTPS app (not local Vite dev).'],
              localDev: true,
            });
          }

          // /api/email/* local dev routes (saves settings locally; live sending runs on the deployed Worker)
          if (req.method === 'GET' && url.pathname === '/api/email/config') {
            return sendJson(res, 200, getLocalEmailSettings());
          }

          if (req.method === 'POST' && url.pathname === '/api/email/config') {
            const body = await readJsonBody<UpdateEmailConfigInput>(req);
            try {
              return sendJson(res, 200, saveLocalEmailConfig(body));
            } catch (err) {
              return sendJson(res, 400, {
                error: err instanceof Error ? err.message : 'Invalid email configuration',
              });
            }
          }

          if (req.method === 'POST' && url.pathname === '/api/email/test') {
            const body = await readJsonBody<{ to?: string | string[] }>(req);
            const parsed = parseEmailList(body.to);
            if (parsed.invalid.length > 0 || parsed.valid.length === 0) {
              return sendJson(res, 400, {
                ok: false,
                error: 'Enter a valid email address to send a test.',
              });
            }
            return sendJson(res, 200, {
              ok: false,
              error: 'Live Resend email delivery runs from the deployed Worker. Use "Open in Mail App" while on local dev.',
              localDev: true,
            });
          }

          if (req.method === 'POST' && url.pathname === '/api/email/send') {
            const body = await readJsonBody<{ to?: string | string[] }>(req);
            if (body.to !== undefined) {
              const parsed = parseEmailList(body.to);
              if (parsed.invalid.length > 0 || parsed.valid.length === 0) {
                return sendJson(res, 400, {
                  ok: false,
                  error: 'Enter at least one valid email address.',
                });
              }
            }
            return sendJson(res, 200, {
              ok: false,
              error: 'Live Resend email delivery runs from the deployed Worker. Use "Open in Mail App" while on local dev.',
              localDev: true,
            });
          }

          // POST /api/reset (convenience for local testing)
          if (req.method === 'POST' && url.pathname === '/api/reset') {
            return sendJson(res, 200, resetStore());
          }

          return sendJson(res, 404, { error: 'Not found' });
        } catch (err) {
          console.error('[The Queue API Error]', err);
          return sendJson(res, 500, {
            error: err instanceof Error ? err.message : 'Internal server error',
          });
        }
      });
    },
  };
}
