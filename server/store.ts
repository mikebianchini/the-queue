import fs from 'node:fs';
import path from 'node:path';
import type {
  NoteAuthor,
  QueueItem,
  QueuePayload,
  TaskNote,
  UpdateItemPatch,
} from '../src/types/queue';
import { createSeedItems, SEED_WORKSPACES } from '../src/lib/seed';

const DB_PATH = path.resolve(process.cwd(), 'server', '.local-db.json');

interface StoreData {
  workspaces: typeof SEED_WORKSPACES;
  items: QueueItem[];
}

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
        // Ensure legacy local items always have notes array and sortOrder
        parsed.items = parsed.items.map((item, idx) => ({
          ...item,
          sortOrder: typeof item.sortOrder === 'number' ? item.sortOrder : idx,
          notes: Array.isArray(item.notes) ? item.notes : [],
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

  return {
    workspaces: data.workspaces,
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

export function createWorkspace(input: {
  slug: string;
  name: string;
  subtitle?: string;
  logoUrl?: string | null;
  titleFont?: string | null;
  repoPath?: string | null;
  githubRepo?: string | null;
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
  persistStore(data);
  return ws;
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
  persistStore(data);
  return updated;
}

export function deleteWorkspace(slug: string): boolean {
  const data = loadStore();
  const before = data.workspaces.length;
  data.workspaces = data.workspaces.filter((w) => w.slug !== slug);
  data.items = data.items.filter((i) => i.workspaceSlug !== slug);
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

  const updated: QueueItem = {
    ...existing,
    ...patch,
    status: nextStatus,
    completedAt,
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
