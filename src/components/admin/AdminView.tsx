import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Layers,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { navigateSpa } from '../../lib/adminAuth';
import {
  addTaskNote,
  createTaskApi,
  createWorkspaceApi,
  deleteTaskNote,
  deleteWorkspaceApi,
  fetchQueue,
  patchItem,
  removeItem,
  removeNoteImage,
  toggleNoteReaction,
  toggleScreenshotReaction,
  updateWorkspaceApi,
} from '../../lib/api';
import {
  COMPOSER_STATUS_ORDER,
  detectTaskCategory,
  STATUS_META,
} from '../../lib/taskMeta';
import type { ThemeMode } from '../../lib/useTheme';
import { usePullToRefresh } from '../../lib/usePullToRefresh';
import { PullToRefreshIndicator } from '../PullToRefreshIndicator';
import { CATEGORY_META, CategoryIcon, StatusIcon } from '../TaskMetaIcons';
import type {
  ItemStatus,
  QueueItem,
  UpdateItemPatch,
  UpsertWorkspaceInput,
  Workspace,
} from '../../types/queue';
import { BrandLockup } from '../BrandLockup';
import { AdminAuthGate } from './AdminAuthGate';
import { AdminItemRow } from './AdminItemRow';
import { ClientManagerModal } from './ClientManagerModal';

type StatusFilter = 'active' | 'done' | 'all';

interface AdminViewProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const AdminView: React.FC<AdminViewProps> = ({ theme, onToggleTheme }) => {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [showQuickAdd, setShowQuickAdd] = useState(false);
  const [showClientManager, setShowClientManager] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');
  const [newTaskStatus, setNewTaskStatus] = useState<ItemStatus>('later');
  const [newTaskClient, setNewTaskClient] = useState<string>('gfuchselite');
  const [newTaskImages, setNewTaskImages] = useState<string[]>([]);
  const [isQuickAdding, setIsQuickAdding] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const newTaskFileRef = useRef<HTMLInputElement>(null);

  const loadAll = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    // A silent reload keeps the current list on screen (used by pull-to-refresh).
    if (!silent) setIsLoading(true);
    try {
      const data = await fetchQueue();
      setWorkspaces(data.workspaces);
      setItems(data.items);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const pull = usePullToRefresh({
    onRefresh: () => loadAll({ silent: true }),
    enabled: !showClientManager,
  });

  const workspaceMap = useMemo(() => {
    const map = new Map<string, Workspace>();
    for (const w of workspaces) map.set(w.slug, w);
    return map;
  }, [workspaces]);

  const workspaceScopedItems = useMemo(() => {
    return selectedWorkspace === 'all'
      ? items
      : items.filter((item) => item.workspaceSlug === selectedWorkspace);
  }, [items, selectedWorkspace]);

  const metrics = useMemo(() => {
    const building = workspaceScopedItems.filter((i) => i.status === 'building').length;
    const queued = workspaceScopedItems.filter((i) => i.status === 'later').length;
    const shipped = workspaceScopedItems.filter((i) => i.status === 'done').length;
    return { building, queued, shipped };
  }, [workspaceScopedItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workspaceScopedItems
      .filter((item) => {
        if (statusFilter === 'active') return item.status !== 'done';
        if (statusFilter === 'done') return item.status === 'done';
        return true;
      })
      .filter((item) => {
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.rawInput.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
  }, [workspaceScopedItems, statusFilter, searchQuery]);

  const groupedSections = useMemo(() => {
    const building = filteredItems.filter((i) => i.status === 'building');
    const upNext = filteredItems
      .filter((i) => i.status === 'later')
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const onHold = filteredItems.filter((i) => i.status === 'on_hold');
    const future = filteredItems.filter((i) => i.status === 'future');
    const done = filteredItems.filter((i) => i.status === 'done');

    return [
      { key: 'building' as ItemStatus, label: 'Building Now', items: building },
      { key: 'later' as ItemStatus, label: 'Up Next', items: upNext },
      { key: 'on_hold' as ItemStatus, label: 'On Hold', items: onHold },
      { key: 'future' as ItemStatus, label: 'Future', items: future },
      { key: 'done' as ItemStatus, label: 'Shipped', items: done },
    ].filter((section) => section.items.length > 0);
  }, [filteredItems]);

  const handleUpdate = async (id: string, patch: UpdateItemPatch) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
    try {
      const updated = await patchItem(id, patch);
      setItems((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch {
      await loadAll();
    }
  };

  const handleDeleteItem = async (id: string) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    try {
      await removeItem(id);
    } catch {
      await loadAll();
    }
  };

  const handleDeleteNote = async (itemId: string, noteId: string) => {
    const updated = await deleteTaskNote(itemId, noteId);
    setItems((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
  };

  const handleRemoveNoteImage = async (itemId: string, noteId: string) => {
    const updated = await removeNoteImage(itemId, noteId);
    setItems((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
  };

  const handleToggleNoteReaction = async (
    itemId: string,
    noteId: string,
    emoji: string,
  ) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        return {
          ...item,
          notes: (item.notes ?? []).map((n) => {
            if (n.id !== noteId) return n;
            const current = n.reactions ?? [];
            const idx = current.findIndex(
              (r) => r.emoji === emoji && r.author === 'builder',
            );
            const next =
              idx >= 0
                ? [...current.slice(0, idx), ...current.slice(idx + 1)]
                : [...current, { emoji, author: 'builder' as const }];
            return { ...n, reactions: next };
          }),
        };
      }),
    );
    try {
      const updated = await toggleNoteReaction(itemId, noteId, emoji, 'builder');
      setItems((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch {
      await loadAll();
    }
  };

  const handleToggleScreenshotReaction = async (itemId: string, emoji: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const current = item.screenshotReactions ?? [];
        const idx = current.findIndex(
          (r) => r.emoji === emoji && r.author === 'builder',
        );
        const next =
          idx >= 0
            ? [...current.slice(0, idx), ...current.slice(idx + 1)]
            : [...current, { emoji, author: 'builder' as const }];
        return { ...item, screenshotReactions: next };
      }),
    );
    try {
      const updated = await toggleScreenshotReaction(itemId, emoji, 'builder');
      setItems((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch {
      await loadAll();
    }
  };

  const handleAddBuilderNote = async (
    itemId: string,
    body: string,
    imageUrl: string | null,
  ) => {
    const updated = await addTaskNote(itemId, {
      author: 'builder',
      authorName: 'Mike',
      body,
      imageUrl,
    });
    setItems((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item)),
    );
  };

  const previewSlug =
    selectedWorkspace === 'all' ? (workspaces[0]?.slug ?? 'gfuchselite') : selectedWorkspace;

  const handleCreateWorkspace = async (input: UpsertWorkspaceInput) => {
    const ws = await createWorkspaceApi(input);
    setWorkspaces((prev) => [...prev.filter((w) => w.slug !== ws.slug), ws]);
    setSelectedWorkspace(ws.slug);
  };

  const handleUpdateWorkspace = async (
    slug: string,
    patch: UpsertWorkspaceInput,
  ) => {
    const updated = await updateWorkspaceApi(slug, patch);
    setWorkspaces((prev) =>
      prev.map((w) => (w.slug === updated.slug ? updated : w)),
    );
  };

  const handleDeleteWorkspace = async (slug: string) => {
    await deleteWorkspaceApi(slug);
    setWorkspaces((prev) => prev.filter((w) => w.slug !== slug));
    setItems((prev) => prev.filter((i) => i.workspaceSlug !== slug));
    if (selectedWorkspace === slug) {
      setSelectedWorkspace('all');
    }
  };

  useEffect(() => {
    if (selectedWorkspace !== 'all') {
      setNewTaskClient(selectedWorkspace);
    } else if (workspaces.length > 0 && !workspaces.some((w) => w.slug === newTaskClient)) {
      setNewTaskClient(workspaces[0].slug);
    }
  }, [selectedWorkspace, workspaces, newTaskClient]);

  const detectedCategory = useMemo(
    () => detectTaskCategory(`${newTaskTitle} ${newTaskNotes}`),
    [newTaskTitle, newTaskNotes],
  );

  const handleNewTaskImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setNewTaskImages((prev) => [...prev, reader.result as string]);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTaskTitle.trim();
    if (!title || isQuickAdding) return;

    setIsQuickAdding(true);
    try {
      const created = await createTaskApi({
        workspaceSlug: newTaskClient || previewSlug,
        title,
        description: '',
        notesText: newTaskNotes.trim() || null,
        notesImages: newTaskImages,
        status: newTaskStatus,
        category: detectedCategory,
      });
      setItems((prev) => [created, ...prev]);
      setNewTaskTitle('');
      setNewTaskNotes('');
      setNewTaskImages([]);
      setNewTaskStatus('later');
      setShowQuickAdd(false);
    } finally {
      setIsQuickAdding(false);
    }
  };

  return (
    <AdminAuthGate>
      <div className="liquid-canvas w-full">
        <header
          className="liquid-glass-header sticky top-0 z-20 border-b"
          style={{
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-4 px-6 py-4">
            <div>
              <div className="flex flex-wrap items-center gap-3">
                <BrandLockup size="lg" />
                <span
                  className="liquid-glass-card inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-[-0.01em]"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  Builder Console
                </span>
              </div>
              <p
                className="mt-1.5 text-[13px]"
                style={{ color: 'var(--text-secondary)' }}
              >
                Triage client queues, reply in threads, and copy prompts for Claude Code
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadAll()}
                className="liquid-glass-card inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-medium active:scale-95"
                style={{ color: 'var(--text-primary)' }}
              >
                <RefreshCw size={14} className={isLoading ? 'animate-spin' : ''} />
                Refresh
              </button>

              <button
                type="button"
                onClick={() => setShowClientManager(true)}
                className="liquid-glass-card inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold active:scale-95"
                style={{ color: 'var(--text-primary)' }}
              >
                <Users size={14} strokeWidth={2.1} />
                Clients
              </button>

              <a
                href={`/?w=${encodeURIComponent(previewSlug)}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa(`/?w=${encodeURIComponent(previewSlug)}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-semibold transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: 'var(--accent-ink)',
                  color: 'var(--accent-ink-fg)',
                }}
              >
                Client View
                <ExternalLink size={13} />
              </a>
            </div>
          </div>
        </header>

        <PullToRefreshIndicator state={pull} />

        <main className="mx-auto max-w-3xl space-y-6 px-6 py-7">
          {/* Quiet Liquid Glass Summary Strip */}
          <div className="liquid-glass-group grid grid-cols-3 divide-x rounded-[22px]"
            style={{ borderColor: 'var(--glass-border-outer)' }}
          >
            {[
              { label: 'Building Now', value: metrics.building, Icon: Zap, iconColor: '#10B981' },
              { label: 'Up Next', value: metrics.queued, Icon: Layers, iconColor: 'var(--text-secondary)' },
              { label: 'Shipped', value: metrics.shipped, Icon: CheckCircle2, iconColor: '#10B981' },
            ].map((stat) => (
              <div
                key={stat.label}
                className="px-5 py-4"
                style={{ borderColor: 'var(--glass-divider)' }}
              >
                <div className="flex items-center gap-1.5">
                  <stat.Icon size={13} strokeWidth={2.2} style={{ color: stat.iconColor }} />
                  <span
                    className="text-[12px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {stat.label}
                  </span>
                </div>
                <div
                  className="mt-1 text-[26px] font-semibold leading-none tabular-nums tracking-[-0.03em]"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          {/* Workspace Filter, Search & Status Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedWorkspace('all')}
                className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-all ${
                  selectedWorkspace === 'all' ? '' : 'liquid-glass-card'
                }`}
                style={{
                  backgroundColor:
                    selectedWorkspace === 'all' ? 'var(--accent-ink)' : undefined,
                  color:
                    selectedWorkspace === 'all'
                      ? 'var(--accent-ink-fg)'
                      : 'var(--text-secondary)',
                }}
              >
                All Clients
              </button>
              {workspaces.map((ws) => {
                const active = selectedWorkspace === ws.slug;
                return (
                  <button
                    key={ws.slug}
                    type="button"
                    onClick={() => setSelectedWorkspace(ws.slug)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-all ${
                      active ? '' : 'liquid-glass-card'
                    }`}
                    style={{
                      backgroundColor: active ? 'var(--accent-ink)' : undefined,
                      color: active
                        ? 'var(--accent-ink-fg)'
                        : 'var(--text-secondary)',
                    }}
                  >
                    {ws.logoUrl && (
                      <img
                        src={ws.logoUrl}
                        alt=""
                        className="h-4 w-4 rounded-[4px] object-cover"
                      />
                    )}
                    {ws.name}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Search Pill */}
              <div className="liquid-glass-card flex items-center gap-2 rounded-full px-3.5 py-1.5">
                <Search size={14} style={{ color: 'var(--text-tertiary)' }} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search"
                  className="w-36 bg-transparent text-[13px] outline-none sm:w-44"
                  style={{ color: 'var(--text-primary)' }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="cursor-pointer"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Status Segmented Pill */}
              <div className="liquid-glass-well inline-flex rounded-full p-[3px]">
                {(['active', 'done', 'all'] as StatusFilter[]).map((tab) => {
                  const active = statusFilter === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStatusFilter(tab)}
                      className={`cursor-pointer rounded-full px-3.5 py-1 text-[12px] font-semibold capitalize transition-all ${
                        active ? 'liquid-glass-thumb' : ''
                      }`}
                      style={{
                        color: active
                          ? 'var(--text-primary)'
                          : 'var(--text-secondary)',
                      }}
                    >
                      {tab}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowQuickAdd((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-transform active:scale-95"
                style={{
                  backgroundColor: 'var(--accent-ink)',
                  color: 'var(--accent-ink-fg)',
                }}
              >
                <Plus size={13} strokeWidth={2.5} />
                <span>New Task</span>
              </button>
            </div>
          </div>

          {/* Inline New Task Composer */}
          {showQuickAdd && (
            <form
              onSubmit={handleQuickAddSubmit}
              className="liquid-glass-card animate-row-in space-y-3.5 rounded-[22px] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="text-[14px] font-semibold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    New Task
                  </span>
                  <select
                    value={newTaskClient}
                    onChange={(e) => setNewTaskClient(e.target.value)}
                    aria-label="Client workspace"
                    className="cursor-pointer rounded-full px-2.5 py-1 text-[12px] font-medium outline-none"
                    style={{
                      backgroundColor: 'var(--glass-subtle)',
                      border: '1px solid var(--border-hairline)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {workspaces.map((ws) => (
                      <option key={ws.slug} value={ws.slug}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${CATEGORY_META[detectedCategory].pillClass}`}
                    title="Auto-detected from task title"
                  >
                    <CategoryIcon category={detectedCategory} size={11} />
                    <span>{CATEGORY_META[detectedCategory].label}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowQuickAdd(false)}
                    aria-label="Close new task form"
                    className="cursor-pointer rounded-full p-1 transition-opacity hover:opacity-80"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                placeholder="Task title (auto-detects Bug, Tweak, or Feature)..."
                className="w-full rounded-[14px] px-3.5 py-2.5 text-[14px] font-medium outline-none placeholder:opacity-55"
                style={{
                  backgroundColor: 'var(--glass-subtle)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
                autoFocus
              />

              <textarea
                rows={2}
                value={newTaskNotes}
                onChange={(e) => setNewTaskNotes(e.target.value)}
                placeholder="Notes / specs (optional — visible to client & included in prompt)..."
                className="w-full resize-none rounded-[14px] px-3.5 py-2.5 text-[13px] outline-none placeholder:opacity-55"
                style={{
                  backgroundColor: 'var(--glass-subtle)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
              />

              {newTaskImages.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {newTaskImages.map((imgUrl, idx) => (
                    <div
                      key={`new-task-img-${idx}`}
                      className="relative overflow-hidden rounded-xl"
                    >
                      <img
                        src={imgUrl}
                        alt={`Attachment ${idx + 1}`}
                        className="h-14 w-14 rounded-xl object-cover"
                      />
                      <button
                        type="button"
                        aria-label="Remove image"
                        onClick={() =>
                          setNewTaskImages((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute right-1 top-1 flex h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-black/65 text-white"
                      >
                        <X size={10} strokeWidth={2.5} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="liquid-glass-well inline-flex flex-wrap rounded-full p-[3px]">
                    {COMPOSER_STATUS_ORDER.map((statusKey) => {
                      const meta = STATUS_META[statusKey];
                      const active = newTaskStatus === statusKey;
                      return (
                        <button
                          key={statusKey}
                          type="button"
                          onClick={() => setNewTaskStatus(statusKey)}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-all ${
                            active ? 'liquid-glass-thumb' : ''
                          }`}
                          style={{
                            color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                          }}
                        >
                          <span className={active ? meta.textClass : 'opacity-70'}>
                            <StatusIcon status={statusKey} size={12} />
                          </span>
                          <span>{meta.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  <input
                    ref={newTaskFileRef}
                    type="file"
                    accept="image/*"
                    onChange={handleNewTaskImageChange}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => newTaskFileRef.current?.click()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition-opacity hover:opacity-80"
                    style={{
                      backgroundColor: 'var(--glass-subtle)',
                      border: '1px solid var(--border-hairline)',
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Camera size={13} strokeWidth={2} />
                    <span>Image</span>
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={!newTaskTitle.trim() || isQuickAdding}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-1.5 text-[13px] font-semibold transition-transform active:scale-95 disabled:opacity-40"
                  style={{
                    backgroundColor: 'var(--accent-ink)',
                    color: 'var(--accent-ink-fg)',
                  }}
                >
                  {isQuickAdding ? (
                    <Loader2 size={13} className="animate-spin" />
                  ) : (
                    <Plus size={14} strokeWidth={2.4} />
                  )}
                  <span>Add Task</span>
                </button>
              </div>
            </form>
          )}

          {/* Grouped Status Sections */}
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="liquid-glass-card h-24 animate-pulse rounded-[22px]"
                />
              ))}
            </div>
          ) : groupedSections.length === 0 ? (
            <div className="liquid-glass-card rounded-[22px] py-16 text-center">
              <p className="text-[15px]" style={{ color: 'var(--text-tertiary)' }}>
                No items match this filter.
              </p>
            </div>
          ) : (
            <div className="space-y-7">
              {groupedSections.map((section) => (
                <section key={section.key} className="space-y-2.5">
                  <div className="flex items-center justify-between px-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className={STATUS_META[section.key].textClass}>
                        <StatusIcon status={section.key} size={13} />
                      </span>
                      <h2
                        className="text-[11px] font-semibold uppercase tracking-[0.07em]"
                        style={{ color: 'var(--text-tertiary)' }}
                      >
                        {section.label}
                      </h2>
                    </div>
                    <span
                      className="liquid-glass-card rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {section.items.length} {section.items.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {section.items.map((item) => (
                      <AdminItemRow
                        key={item.id}
                        item={item}
                        workspace={workspaceMap.get(item.workspaceSlug)}
                        showWorkspaceBadge={selectedWorkspace === 'all'}
                        onUpdate={handleUpdate}
                        onDelete={handleDeleteItem}
                        onAddBuilderNote={handleAddBuilderNote}
                        onDeleteNote={handleDeleteNote}
                        onRemoveNoteImage={handleRemoveNoteImage}
                        onToggleNoteReaction={handleToggleNoteReaction}
                        onToggleScreenshotReaction={handleToggleScreenshotReaction}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}

          {/* Quiet Appearance Switcher at the bottom */}
          <div className="flex justify-center pt-6">
            <button
              type="button"
              onClick={onToggleTheme}
              className="liquid-glass-card inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium opacity-75 transition-opacity hover:opacity-100 active:scale-95"
              style={{ color: 'var(--text-secondary)' }}
            >
              {theme === 'dark' ? (
                <>
                  <Sun size={13} strokeWidth={2} />
                  <span>Light Mode</span>
                </>
              ) : (
                <>
                  <Moon size={13} strokeWidth={2} />
                  <span>Dark Mode</span>
                </>
              )}
            </button>
          </div>
        </main>

        <ClientManagerModal
          open={showClientManager}
          workspaces={workspaces}
          onClose={() => setShowClientManager(false)}
          onCreate={handleCreateWorkspace}
          onUpdate={handleUpdateWorkspace}
          onDelete={handleDeleteWorkspace}
        />
      </div>
    </AdminAuthGate>
  );
};
