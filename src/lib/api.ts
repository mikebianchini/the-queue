import type {
  AgentDispatch,
  DispatchAgent,
  EmailSettingsResponse,
  IntakeResponse,
  NoteAuthor,
  QueueItem,
  QueuePayload,
  SendEmailUpdateResponse,
  TaskNote,
  UpdateEmailConfigInput,
  UpdateItemPatch,
  UpsertWorkspaceInput,
  Workspace,
} from '../types/queue';
import { createSeedItems, SEED_WORKSPACES } from './seed';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';
const LOCAL_STORAGE_KEY = 'the-queue:v1:store';

function readLocalFallback(): QueuePayload {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as QueuePayload;
      if (Array.isArray(parsed.items) && Array.isArray(parsed.workspaces)) {
        parsed.items = parsed.items.map((item, idx) => ({
          ...item,
          sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx,
          notes: Array.isArray(item.notes) ? item.notes : [],
        }));
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }
  const seeded: QueuePayload = {
    workspaces: [...SEED_WORKSPACES],
    items: createSeedItems(),
  };
  writeLocalFallback(seeded);
  return seeded;
}

function writeLocalFallback(payload: QueuePayload): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors
  }
}

/** The server got the request and refused it, so pretending it saved locally would lose it. */
class RejectedByServerError extends Error {}

/** 404/405 can come from a static host with no Worker, where the local fallback still applies. */
function assertSaved(res: Response): void {
  if (res.ok) return;
  if (res.status === 404 || res.status === 405) throw new Error(`HTTP ${res.status}`);
  throw new RejectedByServerError(`HTTP ${res.status}`);
}

export async function fetchQueue(workspaceSlug?: string): Promise<QueuePayload> {
  const query = workspaceSlug ? `?w=${encodeURIComponent(workspaceSlug)}` : '';
  try {
    const res = await fetch(`${API_BASE}/api/items${query}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as QueuePayload;
  } catch {
    const local = readLocalFallback();
    return {
      workspaces: local.workspaces,
      items: workspaceSlug
        ? local.items.filter((item) => item.workspaceSlug === workspaceSlug)
        : local.items,
    };
  }
}

export async function submitIntake(params: {
  workspaceSlug: string;
  rawInput: string;
  screenshotUrl?: string | null;
}): Promise<IntakeResponse> {
  try {
    const res = await fetch(`${API_BASE}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    assertSaved(res);
    return (await res.json()) as IntakeResponse;
  } catch (err) {
    if (err instanceof RejectedByServerError) throw err;
    // Static-host offline fallback (e.g. GitHub Pages before Cloudflare Worker is wired)
    const local = readLocalFallback();
    const now = new Date().toISOString();
    const clauses = params.rawInput
      .split(/(?:\r?\n+|[.!?]+\s+|;\s+|\s+Also\s+)/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);

    const parts = clauses.length > 0 ? clauses : [params.rawInput.trim()];
    const created: QueueItem[] = parts.map((part, idx) => ({
      id: `item-${Date.now()}-${idx}`,
      workspaceSlug: params.workspaceSlug,
      title: part.length > 52 ? `${part.slice(0, 50).trim()}…` : part,
      description: part,
      rawInput: params.rawInput,
      status: 'later',
      starred: false,
      sortOrder: -parts.length + idx,
      category: 'tweak',
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: params.screenshotUrl ?? null,
      notes: [],
      createdAt: now,
      updatedAt: now,
      startedAt: null,
      completedAt: null,
      events: [
        {
          id: `evt-${Date.now()}-${idx}`,
          type: 'created',
          fromStatus: null,
          toStatus: 'later',
          actor: 'client',
          detail: null,
          createdAt: now,
        },
      ],
    }));

    local.items = [...created, ...local.items];
    writeLocalFallback(local);
    return { created, skippedDuplicates: 0, mode: 'fallback' };
  }
}

export async function createTaskApi(params: {
  workspaceSlug: string;
  title: string;
  description?: string;
  notesText?: string | null;
  notesImages?: string[];
  status: QueueItem['status'];
  category: QueueItem['category'];
}): Promise<QueueItem> {
  try {
    const res = await fetch(`${API_BASE}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        direct: true,
        ...params,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { created: QueueItem[] };
    return data.created[0];
  } catch {
    const local = readLocalFallback();
    const now = new Date().toISOString();
    const minOrder = local.items
      .filter((i) => i.workspaceSlug === params.workspaceSlug)
      .reduce((min, i) => Math.min(min, i.sortOrder ?? 0), 0);
    const item: QueueItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      workspaceSlug: params.workspaceSlug,
      title: params.title.trim(),
      description: (params.description || '').trim(),
      rawInput: params.notesText?.trim() || params.description?.trim() || params.title.trim(),
      status: params.status,
      starred: false,
      sortOrder: minOrder - 1,
      category: params.category,
      scopeStatus: 'included',
      quoteAmount: null,
      screenshotUrl: null,
      screenshotReactions: [],
      notesText: params.notesText?.trim() || null,
      notesImages: params.notesImages ?? [],
      notes: [],
      createdAt: now,
      updatedAt: now,
      startedAt: params.status === 'building' ? now : null,
      completedAt: params.status === 'done' ? now : null,
      events: [
        {
          id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          type: 'created',
          fromStatus: null,
          toStatus: params.status,
          actor: 'builder',
          detail: null,
          createdAt: now,
        },
      ],
    };
    local.items = [item, ...local.items];
    writeLocalFallback(local);
    return item;
  }
}

export async function patchItem(id: string, patch: UpdateItemPatch): Promise<QueueItem> {
  try {
    const res = await fetch(`${API_BASE}/api/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { item: QueueItem };
    return data.item;
  } catch {
    const local = readLocalFallback();
    const idx = local.items.findIndex((i) => i.id === id);
    if (idx === -1) throw new Error('Item not found');
    const existing = local.items[idx];
    const now = new Date().toISOString();
    const nextStatus = patch.status ?? existing.status;
    let startedAt = existing.startedAt ?? null;
    const nextEvents = [...(existing.events ?? [])];
    if (nextStatus !== existing.status) {
      nextEvents.push({
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'status_changed',
        fromStatus: existing.status,
        toStatus: nextStatus,
        actor: 'builder',
        detail: null,
        createdAt: now,
      });
      if (nextStatus === 'building' && !startedAt) {
        startedAt = now;
      }
    }
    const updated: QueueItem = {
      ...existing,
      ...patch,
      status: nextStatus,
      startedAt,
      completedAt:
        nextStatus === 'done'
          ? existing.completedAt ?? now
          : null,
      events: nextEvents,
      updatedAt: now,
    };
    local.items[idx] = updated;
    writeLocalFallback(local);
    return updated;
  }
}

export async function addTaskNote(
  itemId: string,
  params: {
    author: NoteAuthor;
    authorName?: string;
    body: string;
    imageUrl?: string | null;
  },
): Promise<QueueItem> {
  try {
    const res = await fetch(`${API_BASE}/api/items/${encodeURIComponent(itemId)}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    assertSaved(res);
    const data = (await res.json()) as { item: QueueItem };
    return data.item;
  } catch (err) {
    if (err instanceof RejectedByServerError) throw err;
    const local = readLocalFallback();
    const idx = local.items.findIndex((i) => i.id === itemId);
    if (idx === -1) throw new Error('Item not found');
    const existing = local.items[idx];
    const ws = local.workspaces.find((w) => w.slug === existing.workspaceSlug);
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
    const updated: QueueItem = {
      ...existing,
      notes: [...(existing.notes ?? []), note],
      updatedAt: now,
    };
    local.items[idx] = updated;
    writeLocalFallback(local);
    return updated;
  }
}

export async function reorderQueueItems(
  workspaceSlug: string,
  orderedIds: string[],
): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/api/items/reorder`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspaceSlug, orderedIds }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch {
    const local = readLocalFallback();
    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, index) => orderMap.set(id, index));
    const now = new Date().toISOString();
    local.items = local.items.map((item) => {
      if (item.workspaceSlug !== workspaceSlug) return item;
      const nextOrder = orderMap.get(item.id);
      if (nextOrder === undefined) return item;
      return { ...item, sortOrder: nextOrder, updatedAt: now };
    });
    writeLocalFallback(local);
  }
}

export async function createWorkspaceApi(
  input: UpsertWorkspaceInput,
): Promise<Workspace> {
  try {
    const res = await fetch(`${API_BASE}/api/workspaces`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { workspace: Workspace };
    return data.workspace;
  } catch {
    const local = readLocalFallback();
    const slug = (input.slug || input.name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const ws: Workspace = {
      slug,
      name: input.name.trim(),
      subtitle: input.subtitle?.trim() || undefined,
      logoUrl: input.logoUrl ?? null,
      titleFont: input.titleFont?.trim() || undefined,
      contactEmails: input.contactEmails,
      emailAutoNotify: input.emailAutoNotify,
    };
    local.workspaces = [...local.workspaces.filter((w) => w.slug !== slug), ws];
    writeLocalFallback(local);
    return ws;
  }
}

export async function updateWorkspaceApi(
  slug: string,
  patch: UpsertWorkspaceInput,
): Promise<Workspace> {
  try {
    const res = await fetch(`${API_BASE}/api/workspaces/${encodeURIComponent(slug)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { workspace: Workspace };
    return data.workspace;
  } catch {
    const local = readLocalFallback();
    const idx = local.workspaces.findIndex((w) => w.slug === slug);
    if (idx === -1) throw new Error('Workspace not found');
    const updated: Workspace = {
      ...local.workspaces[idx],
      name: patch.name.trim(),
      subtitle: patch.subtitle?.trim() || undefined,
      logoUrl: patch.logoUrl !== undefined ? patch.logoUrl : local.workspaces[idx].logoUrl,
      titleFont: patch.titleFont?.trim() || undefined,
      contactEmails:
        patch.contactEmails !== undefined
          ? patch.contactEmails
          : local.workspaces[idx].contactEmails,
      emailAutoNotify:
        patch.emailAutoNotify !== undefined
          ? patch.emailAutoNotify
          : local.workspaces[idx].emailAutoNotify,
    };
    local.workspaces[idx] = updated;
    writeLocalFallback(local);
    return updated;
  }
}

export async function deleteWorkspaceApi(slug: string): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/api/workspaces/${encodeURIComponent(slug)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch {
    const local = readLocalFallback();
    local.workspaces = local.workspaces.filter((w) => w.slug !== slug);
    local.items = local.items.filter((i) => i.workspaceSlug !== slug);
    writeLocalFallback(local);
  }
}

export interface WorkspaceClaudeStatus {
  slug: string;
  hasFireUrl: boolean;
  hasFireToken: boolean;
  hasMcpKey: boolean;
  fireSecretName: string;
  mcpSecretName: string;
}

export async function fetchWorkspaceClaudeStatus(
  slug: string,
): Promise<WorkspaceClaudeStatus | null> {
  try {
    const res = await fetch(
      `${API_BASE}/api/workspaces/${encodeURIComponent(slug)}/claude-status`,
    );
    if (!res.ok) return null;
    return (await res.json()) as WorkspaceClaudeStatus;
  } catch {
    return null;
  }
}

export async function saveWorkspaceClaudeConfig(
  slug: string,
  config: {
    claudeFireUrl?: string | null;
    claudeFireToken?: string | null;
    mcpKey?: string | null;
  },
): Promise<WorkspaceClaudeStatus> {
  const res = await fetch(
    `${API_BASE}/api/workspaces/${encodeURIComponent(slug)}/claude-config`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    },
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as WorkspaceClaudeStatus;
}

export interface TestClaudeResult {
  mcpOk: boolean;
  taskCount: number;
  hasValidFireUrl: boolean;
  hasFireToken: boolean;
  fireOk: boolean | null;
  fireMessage: string;
  sessionUrl: string | null;
}

export async function testWorkspaceClaudeConnection(
  slug: string,
  sendPing = true,
): Promise<TestClaudeResult> {
  const res = await fetch(
    `${API_BASE}/api/workspaces/${encodeURIComponent(slug)}/test-claude`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sendPing }),
    },
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as TestClaudeResult;
}

export async function importWorkspaceBrandApi(params: {
  websiteUrl?: string;
  githubRepo?: string;
}): Promise<import('../types/queue').ExtractedBrand> {
  const res = await fetch(`${API_BASE}/api/workspaces/import-brand`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    brand: import('../types/queue').ExtractedBrand;
  };
  return data.brand;
}

export async function deleteTaskNote(itemId: string, noteId: string): Promise<QueueItem> {
  try {
    const res = await fetch(
      `${API_BASE}/api/items/${encodeURIComponent(itemId)}/notes/${encodeURIComponent(noteId)}`,
      { method: 'DELETE' },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { item: QueueItem };
    return data.item;
  } catch {
    const local = readLocalFallback();
    const idx = local.items.findIndex((i) => i.id === itemId);
    if (idx === -1) throw new Error('Item not found');
    const updated: QueueItem = {
      ...local.items[idx],
      notes: (local.items[idx].notes ?? []).filter((n) => n.id !== noteId),
      updatedAt: new Date().toISOString(),
    };
    local.items[idx] = updated;
    writeLocalFallback(local);
    return updated;
  }
}

export async function removeNoteImage(itemId: string, noteId: string): Promise<QueueItem> {
  try {
    const res = await fetch(
      `${API_BASE}/api/items/${encodeURIComponent(itemId)}/notes/${encodeURIComponent(noteId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageUrl: null }),
      },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { item: QueueItem };
    return data.item;
  } catch {
    const local = readLocalFallback();
    const idx = local.items.findIndex((i) => i.id === itemId);
    if (idx === -1) throw new Error('Item not found');
    const updated: QueueItem = {
      ...local.items[idx],
      notes: (local.items[idx].notes ?? [])
        .map((n) => (n.id === noteId ? { ...n, imageUrl: null } : n))
        .filter((n) => Boolean(n.body || n.imageUrl)),
      updatedAt: new Date().toISOString(),
    };
    local.items[idx] = updated;
    writeLocalFallback(local);
    return updated;
  }
}

export async function toggleNoteReaction(
  itemId: string,
  noteId: string,
  emoji: string,
  author: NoteAuthor,
): Promise<QueueItem> {
  try {
    const res = await fetch(
      `${API_BASE}/api/items/${encodeURIComponent(itemId)}/notes/${encodeURIComponent(noteId)}/reactions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emoji, author }),
      },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { item: QueueItem };
    return data.item;
  } catch {
    const local = readLocalFallback();
    const idx = local.items.findIndex((i) => i.id === itemId);
    if (idx === -1) throw new Error('Item not found');
    const updated: QueueItem = {
      ...local.items[idx],
      notes: (local.items[idx].notes ?? []).map((n) => {
        if (n.id !== noteId) return n;
        const current = n.reactions ?? [];
        const rIdx = current.findIndex((r) => r.emoji === emoji && r.author === author);
        const next =
          rIdx >= 0
            ? [...current.slice(0, rIdx), ...current.slice(rIdx + 1)]
            : [...current, { emoji, author }];
        return { ...n, reactions: next };
      }),
      updatedAt: new Date().toISOString(),
    };
    local.items[idx] = updated;
    writeLocalFallback(local);
    return updated;
  }
}

export async function toggleScreenshotReaction(
  itemId: string,
  emoji: string,
  author: NoteAuthor,
): Promise<QueueItem> {
  try {
    const res = await fetch(
      `${API_BASE}/api/items/${encodeURIComponent(itemId)}/screenshot-reactions`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emoji, author }),
      },
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as { item: QueueItem };
    return data.item;
  } catch {
    const local = readLocalFallback();
    const idx = local.items.findIndex((i) => i.id === itemId);
    if (idx === -1) throw new Error('Item not found');
    const current = local.items[idx].screenshotReactions ?? [];
    const rIdx = current.findIndex((r) => r.emoji === emoji && r.author === author);
    const next =
      rIdx >= 0
        ? [...current.slice(0, rIdx), ...current.slice(rIdx + 1)]
        : [...current, { emoji, author }];
    const updated: QueueItem = {
      ...local.items[idx],
      screenshotReactions: next,
      updatedAt: new Date().toISOString(),
    };
    local.items[idx] = updated;
    writeLocalFallback(local);
    return updated;
  }
}

export async function dispatchToAgentApi(params: {
  itemId: string;
  agent: DispatchAgent;
  prompt: string;
}): Promise<{ dispatch: AgentDispatch | null; needsGithubToken?: boolean }> {
  const res = await fetch(`${API_BASE}/api/dispatches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || `HTTP ${res.status}`);
  }
  return (await res.json()) as {
    dispatch: AgentDispatch | null;
    needsGithubToken?: boolean;
  };
}

export async function suggestTaskTitle(params: {
  currentTitle: string;
  notesText: string;
  description?: string;
}): Promise<string | null> {
  try {
    const res = await fetch(`${API_BASE}/api/suggest-title`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { suggestedTitle?: string | null };
    return data.suggestedTitle?.trim() || null;
  } catch {
    return null;
  }
}

export interface PushStatusResponse {
  subscribed: boolean;
  subscriptionCount: number;
  notifyNewTasks: boolean;
  notifyClientComments: boolean;
  localDev?: boolean;
}

export interface PushTestResponse {
  sent: number;
  failed: number;
  pruned: number;
  errors: string[];
  localDev?: boolean;
}

export async function fetchPushPublicKey(): Promise<{
  publicKey: string | null;
  localDev?: boolean;
}> {
  const res = await fetch(`${API_BASE}/api/push/public-key`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as { publicKey: string | null; localDev?: boolean };
}

export async function fetchPushStatus(endpoint?: string | null): Promise<PushStatusResponse> {
  const query = endpoint ? `?endpoint=${encodeURIComponent(endpoint)}` : '';
  const res = await fetch(`${API_BASE}/api/push/status${query}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as PushStatusResponse;
}

export async function subscribePushApi(params: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  deviceLabel?: string | null;
  notifyNewTasks?: boolean;
  notifyClientComments?: boolean;
}): Promise<PushStatusResponse> {
  const res = await fetch(`${API_BASE}/api/push/subscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as PushStatusResponse;
}

export async function unsubscribePushApi(endpoint: string): Promise<PushStatusResponse> {
  const res = await fetch(`${API_BASE}/api/push/unsubscribe`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as PushStatusResponse;
}

export async function sendTestPushApi(endpoint?: string | null): Promise<PushTestResponse> {
  const res = await fetch(`${API_BASE}/api/push/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(endpoint ? { endpoint } : {}),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as PushTestResponse;
}

export async function fetchEmailSettings(): Promise<EmailSettingsResponse> {
  const res = await fetch(`${API_BASE}/api/email/config`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as EmailSettingsResponse;
}

export async function updateEmailConfigApi(
  input: UpdateEmailConfigInput,
): Promise<EmailSettingsResponse> {
  const res = await fetch(`${API_BASE}/api/email/config`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return (await res.json()) as EmailSettingsResponse;
}

export async function sendTestEmailApi(to: string): Promise<SendEmailUpdateResponse> {
  const res = await fetch(`${API_BASE}/api/email/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ to }),
  });
  const data = (await res.json().catch(() => ({}))) as SendEmailUpdateResponse;
  if (!res.ok && !data.error) {
    throw new Error(`HTTP ${res.status}`);
  }
  return {
    ...data,
    ok: Boolean(res.ok && data.ok),
  };
}

export async function sendEmailUpdateApi(params: {
  workspaceSlug: string;
  itemId?: string | null;
  to?: string[];
  subject?: string;
  customMessage?: string | null;
  saveRecipientsToWorkspace?: boolean;
}): Promise<SendEmailUpdateResponse> {
  const res = await fetch(`${API_BASE}/api/email/send`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json().catch(() => ({}))) as SendEmailUpdateResponse;
  if (!res.ok && !data.error) {
    throw new Error(`HTTP ${res.status}`);
  }
  return {
    ...data,
    ok: Boolean(res.ok && data.ok),
  };
}

export async function removeItem(id: string): Promise<void> {
  try {
    const res = await fetch(`${API_BASE}/api/items/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  } catch {
    const local = readLocalFallback();
    local.items = local.items.filter((i) => i.id !== id);
    writeLocalFallback(local);
  }
}
