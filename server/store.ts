import fs from 'node:fs';
import path from 'node:path';
import type {
  EmailSettingsResponse,
  NoteAuthor,
  QueueItem,
  QueuePayload,
  TaskNote,
  UpdateEmailConfigInput,
  UpdateItemPatch,
  WorkspaceEmailSettings,
} from '../src/types/queue';
import { createSeedItems, SEED_WORKSPACES } from '../src/lib/seed';
import { parseEmailList } from '../src/lib/emailDraft';

const DB_PATH = path.resolve(process.cwd(), 'server', '.local-db.json');

interface LocalEmailConfig {
  resendApiKey: string | null;
  fromEmail: string;
  fromName: string;
  replyTo: string;
  timezone: string;
  autoEnabled: boolean;
  notifyOnShipped: boolean;
  notifyOnStarted: boolean;
  notifyOnBuilderNote: boolean;
  lastSentAt: string | null;
  lastError: string | null;
}

interface StoreData {
  workspaces: typeof SEED_WORKSPACES;
  items: QueueItem[];
  emailConfig?: LocalEmailConfig;
  workspaceEmails?: Record<string, WorkspaceEmailSettings>;
}

const DEFAULT_LOCAL_EMAIL_CONFIG: LocalEmailConfig = {
  resendApiKey: null,
  fromEmail: '',
  fromName: 'The Queue',
  replyTo: '',
  timezone: 'America/Los_Angeles',
  autoEnabled: true,
  notifyOnShipped: true,
  notifyOnStarted: true,
  notifyOnBuilderNote: true,
  lastSentAt: null,
  lastError: null,
};

let memoryStore: StoreData | null = null;

function loadStore(): StoreData {
  if (memoryStore) return memoryStore;

  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as StoreData;
      if (Array.isArray(parsed.items) && Array.isArray(parsed.workspaces)) {
        // Hydrate seed workspace branding fields (logoUrl, titleFont, subtitle)
        parsed.workspaces = parsed.workspaces.map((ws) => {
          const seedWs = SEED_WORKSPACES.find((s) => s.slug === ws.slug);
          return seedWs ? { ...seedWs, ...ws, logoUrl: ws.logoUrl ?? seedWs.logoUrl, titleFont: ws.titleFont ?? seedWs.titleFont } : ws;
        });
        // Ensure legacy local items always have notes array, sortOrder, events, and startedAt
        parsed.items = parsed.items.map((item, idx) => ({
          ...item,
          sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx,
          notes: Array.isArray(item.notes) ? item.notes : [],
          events: Array.isArray(item.events) ? item.events : [],
          startedAt: item.startedAt ?? (item.status === 'building' ? item.updatedAt : null),
        }));
        memoryStore = parsed;
        return memoryStore;
      }
    }
  } catch {
    // Fall back to fresh seed data if local JSON is corrupt or unreadable.
  }

  memoryStore = {
    workspaces: [...SEED_WORKSPACES],
    items: createSeedItems(),
  };
  persistStore(memoryStore);
  return memoryStore;
}

function persistStore(data: StoreData): void {
  try {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf-8');
  } catch {
    // Keep operating in-memory if filesystem write fails.
  }
}

export function getQueue(workspaceSlug?: string): QueuePayload {
  const data = loadStore();
  const items = workspaceSlug
    ? data.items.filter((item) => item.workspaceSlug === workspaceSlug)
    : data.items;

  // Never expose client contact emails on /api/items payloads (parity with Worker)
  const workspaces = data.workspaces.map((ws) => {
    const { contactEmails: _emails, emailAutoNotify: _auto, ...rest } = ws;
    return rest;
  });

  return {
    workspaces,
    items,
  };
}

export function ensureWorkspace(slug: string): void {
  const data = loadStore();
  if (!data.workspaces.some((w) => w.slug === slug)) {
    const formatted = slug
      .replace(/[-_]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
    data.workspaces.push({ slug, name: formatted });
    persistStore(data);
  }
}

export function getLocalEmailSettings(): EmailSettingsResponse {
  const data = loadStore();
  const cfg = { ...DEFAULT_LOCAL_EMAIL_CONFIG, ...(data.emailConfig ?? {}) };
  const hasApiKey = Boolean(cfg.resendApiKey?.trim());
  const fromEmail = cfg.fromEmail.trim();
  return {
    configured: Boolean(hasApiKey && fromEmail),
    hasApiKey,
    apiKeySource: hasApiKey ? 'ui' : null,
    fromEmail,
    fromName: cfg.fromName || 'The Queue',
    replyTo: cfg.replyTo || '',
    timezone: cfg.timezone || 'America/Los_Angeles',
    autoEnabled: cfg.autoEnabled,
    notifyOnShipped: cfg.notifyOnShipped,
    notifyOnStarted: cfg.notifyOnStarted,
    notifyOnBuilderNote: cfg.notifyOnBuilderNote,
    lastSentAt: cfg.lastSentAt,
    lastError: cfg.lastError,
    workspaces: { ...(data.workspaceEmails ?? {}) },
    localDev: true,
  };
}

export function saveLocalEmailConfig(input: UpdateEmailConfigInput): EmailSettingsResponse {
  const data = loadStore();
  const current: LocalEmailConfig = { ...DEFAULT_LOCAL_EMAIL_CONFIG, ...(data.emailConfig ?? {}) };
  if (input.resendApiKey !== undefined) {
    current.resendApiKey = input.resendApiKey?.trim() || null;
  }
  if (input.fromEmail !== undefined) {
    const cleaned = input.fromEmail.trim();
    if (cleaned) {
      const parsed = parseEmailList(cleaned);
      if (parsed.invalid.length > 0 || parsed.valid.length !== 1) {
        throw new Error('Enter a valid From Email address (e.g., updates@yourdomain.com).');
      }
      current.fromEmail = cleaned.includes('<') && cleaned.includes('>') ? cleaned : parsed.valid[0];
    } else {
      current.fromEmail = '';
    }
  }
  if (input.fromName !== undefined) current.fromName = input.fromName.trim() || 'The Queue';
  if (input.replyTo !== undefined) {
    const cleaned = input.replyTo.trim();
    if (cleaned) {
      const parsed = parseEmailList(cleaned);
      if (parsed.invalid.length > 0 || parsed.valid.length !== 1) {
        throw new Error('Enter a valid Reply-To email address.');
      }
      current.replyTo = parsed.valid[0];
    } else {
      current.replyTo = '';
    }
  }
  if (input.timezone !== undefined && input.timezone.trim()) current.timezone = input.timezone.trim();
  if (input.autoEnabled !== undefined) current.autoEnabled = input.autoEnabled;
  if (input.notifyOnShipped !== undefined) current.notifyOnShipped = input.notifyOnShipped;
  if (input.notifyOnStarted !== undefined) current.notifyOnStarted = input.notifyOnStarted;
  if (input.notifyOnBuilderNote !== undefined) current.notifyOnBuilderNote = input.notifyOnBuilderNote;

  data.emailConfig = current;
  persistStore(data);
  return getLocalEmailSettings();
}

export function saveLocalWorkspaceEmails(
  slug: string,
  emails: string[],
  autoNotify?: boolean,
): WorkspaceEmailSettings {
  const data = loadStore();
  if (!data.workspaceEmails) data.workspaceEmails = {};
  const existing = data.workspaceEmails[slug];
  const next: WorkspaceEmailSettings = {
    emails: parseEmailList(emails).valid,
    autoNotify: autoNotify !== undefined ? autoNotify : (existing?.autoNotify ?? true),
  };
  data.workspaceEmails[slug] = next;
  persistStore(data);
  return next;
}

export function recordLocalTaskEmailEvent(itemId: string, detail: string): QueueItem | null {
  const data = loadStore();
  const idx = data.items.findIndex((i) => i.id === itemId);
  if (idx === -1) return null;
  const now = new Date().toISOString();
  const existing = data.items[idx];
  const updated: QueueItem = {
    ...existing,
    events: [
      ...(existing.events ?? []),
      {
        id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        type: 'emailed',
        fromStatus: existing.status,
        toStatus: existing.status,
        actor: 'builder',
        detail,
        createdAt: now,
      },
    ],
    updatedAt: now,
  };
  data.items[idx] = updated;
  persistStore(data);
  return updated;
}

export function createWorkspace(input: {
  slug: string;
  name: string;
  subtitle?: string;
  logoUrl?: string | null;
  titleFont?: string | null;
  repoPath?: string | null;
  githubRepo?: string | null;
  contactEmails?: string[];
  emailAutoNotify?: boolean;
}): StoreData['workspaces'][number] {
  const data = loadStore();
  const slug = input.slug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
  const existingIdx = data.workspaces.findIndex((w) => w.slug === slug);
  const ws = {
    slug,
    name: input.name.trim(),
    subtitle: input.subtitle?.trim() || undefined,
    logoUrl: input.logoUrl ?? null,
    titleFont: input.titleFont?.trim() || undefined,
    repoPath: input.repoPath?.trim() || undefined,
    githubRepo: input.githubRepo?.trim() || undefined,
  };
  if (existingIdx >= 0) {
    data.workspaces[existingIdx] = ws;
  } else {
    data.workspaces.push(ws);
  }
  let emailSettings: WorkspaceEmailSettings = data.workspaceEmails?.[slug] ?? {
    emails: [],
    autoNotify: true,
  };
  if (input.contactEmails !== undefined || input.emailAutoNotify !== undefined) {
    if (!data.workspaceEmails) data.workspaceEmails = {};
    emailSettings = {
      emails:
        input.contactEmails !== undefined
          ? parseEmailList(input.contactEmails).valid
          : emailSettings.emails,
      autoNotify:
        input.emailAutoNotify !== undefined ? input.emailAutoNotify : emailSettings.autoNotify,
    };
    data.workspaceEmails[slug] = emailSettings;
  }
  persistStore(data);
  return {
    ...ws,
    contactEmails: emailSettings.emails,
    emailAutoNotify: emailSettings.autoNotify,
  };
}

export function updateWorkspace(
  slug: string,
  patch: {
    name?: string;
    subtitle?: string;
    logoUrl?: string | null;
    titleFont?: string | null;
    repoPath?: string | null;
    githubRepo?: string | null;
    contactEmails?: string[];
    emailAutoNotify?: boolean;
  },
): StoreData['workspaces'][number] | null {
  const data = loadStore();
  const idx = data.workspaces.findIndex((w) => w.slug === slug);
  if (idx === -1) return null;
  const existing = data.workspaces[idx];
  const updated = {
    ...existing,
    name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
    subtitle:
      patch.subtitle !== undefined ? patch.subtitle.trim() || undefined : existing.subtitle,
    logoUrl: patch.logoUrl !== undefined ? patch.logoUrl : existing.logoUrl,
    titleFont:
      patch.titleFont !== undefined ? patch.titleFont?.trim() || undefined : existing.titleFont,
    repoPath:
      patch.repoPath !== undefined ? patch.repoPath?.trim() || undefined : existing.repoPath,
    githubRepo:
      patch.githubRepo !== undefined ? patch.githubRepo?.trim() || undefined : existing.githubRepo,
  };
  data.workspaces[idx] = updated;
  let emailSettings: WorkspaceEmailSettings = data.workspaceEmails?.[slug] ?? {
    emails: [],
    autoNotify: true,
  };
  if (patch.contactEmails !== undefined || patch.emailAutoNotify !== undefined) {
    if (!data.workspaceEmails) data.workspaceEmails = {};
    emailSettings = {
      emails:
        patch.contactEmails !== undefined
          ? parseEmailList(patch.contactEmails).valid
          : emailSettings.emails,
      autoNotify:
        patch.emailAutoNotify !== undefined ? patch.emailAutoNotify : emailSettings.autoNotify,
    };
    data.workspaceEmails[slug] = emailSettings;
  }
  persistStore(data);
  return {
    ...updated,
    contactEmails: emailSettings.emails,
    emailAutoNotify: emailSettings.autoNotify,
  };
}

export function deleteWorkspace(slug: string): boolean {
  const data = loadStore();
  const before = data.workspaces.length;
  data.workspaces = data.workspaces.filter((w) => w.slug !== slug);
  data.items = data.items.filter((i) => i.workspaceSlug !== slug);
  if (data.workspaceEmails) {
    delete data.workspaceEmails[slug];
  }
  if (data.workspaces.length !== before) {
    persistStore(data);
    return true;
  }
  return false;
}

export function addItems(newItems: QueueItem[]): QueueItem[] {
  const data = loadStore();
  data.items = [...newItems, ...data.items];
  persistStore(data);
  return newItems;
}

export function updateItem(id: string, patch: UpdateItemPatch): QueueItem | null {
  const data = loadStore();
  const idx = data.items.findIndex((item) => item.id === id);
  if (idx === -1) return null;

  const existing = data.items[idx];
  const now = new Date().toISOString();

  const nextStatus = patch.status ?? existing.status;
  let completedAt = existing.completedAt;
  if (nextStatus === 'done' && existing.status !== 'done') {
    completedAt = now;
  } else if (nextStatus !== 'done') {
    completedAt = null;
  }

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
    completedAt,
    events: nextEvents,
    updatedAt: now,
  };

  data.items[idx] = updated;
  persistStore(data);
  return updated;
}

export function addNoteToItem(
  id: string,
  params: {
    author: NoteAuthor;
    authorName?: string;
    body: string;
    imageUrl?: string | null;
  },
): { item: QueueItem; note: TaskNote } | null {
  const data = loadStore();
  const idx = data.items.findIndex((item) => item.id === id);
  if (idx === -1) return null;

  const existing = data.items[idx];
  const workspace = data.workspaces.find((w) => w.slug === existing.workspaceSlug);
  const now = new Date().toISOString();

  const note: TaskNote = {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    author: params.author,
    authorName:
      params.authorName?.trim() ||
      (params.author === 'builder' ? 'Mike' : workspace?.name ?? 'Client'),
    body: params.body.trim(),
    imageUrl: params.imageUrl ?? null,
    createdAt: now,
  };

  const updated: QueueItem = {
    ...existing,
    notes: [...(existing.notes ?? []), note],
    updatedAt: now,
  };

  data.items[idx] = updated;
  persistStore(data);
  return { item: updated, note };
}

export function deleteNoteFromItem(itemId: string, noteId: string): QueueItem | null {
  const data = loadStore();
  const idx = data.items.findIndex((item) => item.id === itemId);
  if (idx === -1) return null;
  const existing = data.items[idx];
  const updated: QueueItem = {
    ...existing,
    notes: (existing.notes ?? []).filter((n) => n.id !== noteId),
    updatedAt: new Date().toISOString(),
  };
  data.items[idx] = updated;
  persistStore(data);
  return updated;
}

export function updateNoteInItem(
  itemId: string,
  noteId: string,
  patch: { body?: string; imageUrl?: string | null },
): QueueItem | null {
  const data = loadStore();
  const idx = data.items.findIndex((item) => item.id === itemId);
  if (idx === -1) return null;
  const existing = data.items[idx];
  const nextNotes = (existing.notes ?? [])
    .map((n) => {
      if (n.id !== noteId) return n;
      return {
        ...n,
        body: patch.body !== undefined ? patch.body.trim() : n.body,
        imageUrl: patch.imageUrl !== undefined ? patch.imageUrl : n.imageUrl,
      };
    })
    .filter((n) => Boolean(n.body || n.imageUrl));

  const updated: QueueItem = {
    ...existing,
    notes: nextNotes,
    updatedAt: new Date().toISOString(),
  };
  data.items[idx] = updated;
  persistStore(data);
  return updated;
}

export function toggleNoteReactionInItem(
  itemId: string,
  noteId: string,
  emoji: string,
  author: NoteAuthor,
): QueueItem | null {
  const data = loadStore();
  const idx = data.items.findIndex((item) => item.id === itemId);
  if (idx === -1) return null;
  const existing = data.items[idx];
  const nextNotes = (existing.notes ?? []).map((n) => {
    if (n.id !== noteId) return n;
    const current = n.reactions ?? [];
    const rIdx = current.findIndex((r) => r.emoji === emoji && r.author === author);
    const next =
      rIdx >= 0
        ? [...current.slice(0, rIdx), ...current.slice(rIdx + 1)]
        : [...current, { emoji, author }];
    return { ...n, reactions: next };
  });

  const updated: QueueItem = {
    ...existing,
    notes: nextNotes,
    updatedAt: new Date().toISOString(),
  };
  data.items[idx] = updated;
  persistStore(data);
  return updated;
}

export function toggleScreenshotReactionInItem(
  itemId: string,
  emoji: string,
  author: NoteAuthor,
): QueueItem | null {
  const data = loadStore();
  const idx = data.items.findIndex((item) => item.id === itemId);
  if (idx === -1) return null;
  const existing = data.items[idx];
  const current = existing.screenshotReactions ?? [];
  const rIdx = current.findIndex((r) => r.emoji === emoji && r.author === author);
  const next =
    rIdx >= 0
      ? [...current.slice(0, rIdx), ...current.slice(rIdx + 1)]
      : [...current, { emoji, author }];

  const updated: QueueItem = {
    ...existing,
    screenshotReactions: next,
    updatedAt: new Date().toISOString(),
  };
  data.items[idx] = updated;
  persistStore(data);
  return updated;
}

export function reorderItems(workspaceSlug: string, orderedIds: string[]): QueueItem[] {
  const data = loadStore();
  const orderMap = new Map<string, number>();
  orderedIds.forEach((id, index) => orderMap.set(id, index));
  const now = new Date().toISOString();

  data.items = data.items.map((item) => {
    if (item.workspaceSlug !== workspaceSlug) return item;
    const nextOrder = orderMap.get(item.id);
    if (nextOrder === undefined) return item;
    return {
      ...item,
      sortOrder: nextOrder,
      updatedAt: now,
    };
  });

  persistStore(data);
  return data.items.filter((i) => i.workspaceSlug === workspaceSlug);
}

export function deleteItem(id: string): boolean {
  const data = loadStore();
  const before = data.items.length;
  data.items = data.items.filter((item) => item.id !== id);
  if (data.items.length !== before) {
    persistStore(data);
    return true;
  }
  return false;
}

export function resetStore(): QueuePayload {
  memoryStore = {
    workspaces: [...SEED_WORKSPACES],
    items: createSeedItems(),
  };
  persistStore(memoryStore);
  return memoryStore;
}
