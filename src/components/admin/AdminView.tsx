import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Camera,
  Check,
  ChevronDown,
  ExternalLink,
  Loader2,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sun,
  X,
} from 'lucide-react';
import { navigateSpa } from '../../lib/adminAuth';
import {
  addTaskNote,
  createTaskApi,
  createWorkspaceApi,
  deleteTaskNote,
  deleteWorkspaceApi,
  fetchEmailSettings,
  fetchPushStatus,
  fetchQueue,
  patchItem,
  removeItem,
  removeNoteImage,
  toggleNoteReaction,
  toggleScreenshotReaction,
  updateWorkspaceApi,
} from '../../lib/api';
import {
  clearAppBadgeSafely,
  getCurrentPushSubscription,
  isPushSupported,
} from '../../lib/pushNotifications';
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
  EmailSettingsResponse,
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
import { EmailUpdateModal } from './EmailUpdateModal';
import { PushNotificationModal } from './PushNotificationModal';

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
  const [showNotifications, setShowNotifications] = useState(false);
  const [notificationsTab, setNotificationsTab] = useState<'push' | 'email'>('push');
  const [pushEnabled, setPushEnabled] = useState(false);
  const [emailSettings, setEmailSettings] = useState<EmailSettingsResponse | null>(null);
  const [emailSettingsLoading, setEmailSettingsLoading] = useState(false);
  const [emailModalTarget, setEmailModalTarget] = useState<{
    workspace: Workspace;
    item?: QueueItem | null;
  } | null>(null);
  const [focusedItemId, setFocusedItemId] = useState<string | null>(null);
  const [clientMenuOpen, setClientMenuOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskNotes, setNewTaskNotes] = useState('');
  const [newTaskStatus, setNewTaskStatus] = useState<ItemStatus>('later');
  const [newTaskClient, setNewTaskClient] = useState<string>('gfuchselite');
  const [newTaskImages, setNewTaskImages] = useState<string[]>([]);
  const [isQuickAdding, setIsQuickAdding] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const newTaskFileRef = useRef<HTMLInputElement>(null);
  const clientMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!clientMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (clientMenuRef.current && !clientMenuRef.current.contains(e.target as Node)) {
        setClientMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [clientMenuOpen]);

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

  const loadEmailSettings = useCallback(async () => {
    setEmailSettingsLoading(true);
    try {
      const data = await fetchEmailSettings();
      setEmailSettings(data);
    } catch {
      // Keep prior settings if unreachable
    } finally {
      setEmailSettingsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
    void loadEmailSettings();
  }, [loadAll, loadEmailSettings]);

  const refreshPushEnabled = useCallback(async () => {
    if (!isPushSupported()) {
      setPushEnabled(false);
      return;
    }
    try {
      const sub = await getCurrentPushSubscription();
      if (!sub) {
        setPushEnabled(false);
        return;
      }
      const status = await fetchPushStatus(sub.endpoint);
      setPushEnabled(Boolean(status.subscribed));
    } catch {
      setPushEnabled(false);
    }
  }, []);

  useEffect(() => {
    void refreshPushEnabled();
  }, [refreshPushEnabled]);

  // Clear Home Screen app badge whenever the admin console is opened or brought to foreground
  useEffect(() => {
    clearAppBadgeSafely();
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        clearAppBadgeSafely();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    return () => {
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, []);

  // Read deep link params (?w=<slug>&item=<id>) on mount, popstate, and SW notification clicks
  useEffect(() => {
    const applyFromSearch = (search: string, shouldReload: boolean) => {
      const params = new URLSearchParams(search);
      const ws = params.get('w')?.trim().toLowerCase();
      const itemId = params.get('item')?.trim();
      if (ws) setSelectedWorkspace(ws);
      if (itemId) {
        setSearchQuery('');
        setFocusedItemId(itemId);
        if (shouldReload) void loadAll({ silent: true });
      }
    };

    applyFromSearch(window.location.search, false);

    const onPopState = () => applyFromSearch(window.location.search, true);
    window.addEventListener('popstate', onPopState);

    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        itemId?: string | null;
        workspaceSlug?: string | null;
      } | null;
      if (!data || data.type !== 'PUSH_OPEN_TASK') return;
      clearAppBadgeSafely();
      if (data.workspaceSlug) {
        setSelectedWorkspace(data.workspaceSlug.toLowerCase());
      }
      if (data.itemId) {
        setSearchQuery('');
        setFocusedItemId(data.itemId);
      }
      void loadAll({ silent: true });
    };

    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => {
      window.removeEventListener('popstate', onPopState);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [loadAll]);

  // Ensure a deep-linked task is visible under the active workspace/status filters
  useEffect(() => {
    if (!focusedItemId || items.length === 0) return;
    const target = items.find((i) => i.id === focusedItemId);
    if (!target) return;
    if (selectedWorkspace !== 'all' && selectedWorkspace !== target.workspaceSlug) {
      setSelectedWorkspace('all');
    }
    if (target.status === 'done' && statusFilter === 'active') {
      setStatusFilter('all');
    } else if (target.status !== 'done' && statusFilter === 'done') {
      setStatusFilter('active');
    }
    // Strip ?item= once matched so subsequent manual refreshes stay clean
    const url = new URL(window.location.href);
    if (url.searchParams.has('item')) {
      url.searchParams.delete('item');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, [focusedItemId, items, selectedWorkspace, statusFilter]);

  const pull = usePullToRefresh({
    onRefresh: () => loadAll({ silent: true }),
    enabled: !showClientManager && !showNotifications && !emailModalTarget,
  });

  const enrichedWorkspaces = useMemo(() => {
    const emailMap = emailSettings?.workspaces ?? {};
    return workspaces.map((ws) => {
      const es = emailMap[ws.slug];
      if (!es) return ws;
      return {
        ...ws,
        contactEmails: es.emails,
        emailAutoNotify: es.autoNotify,
      };
    });
  }, [workspaces, emailSettings]);

  const workspaceMap = useMemo(() => {
    const map = new Map<string, Workspace>();
    for (const w of enrichedWorkspaces) map.set(w.slug, w);
    return map;
  }, [enrichedWorkspaces]);

  const workspaceScopedItems = useMemo(() => {
    return selectedWorkspace === 'all'
      ? items
      : items.filter((item) => item.workspaceSlug === selectedWorkspace);
  }, [items, selectedWorkspace]);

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
      .sort((a, b) => {
        if (statusFilter === 'done') {
          return (
            new Date(b.completedAt ?? b.updatedAt).getTime() -
            new Date(a.completedAt ?? a.updatedAt).getTime()
          );
        }
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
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
    const now = new Date().toISOString();
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        const nextStatus = patch.status ?? item.status;
        return {
          ...item,
          ...patch,
          startedAt:
            nextStatus === 'building' && !item.startedAt ? now : item.startedAt,
          completedAt:
            nextStatus === 'done'
              ? item.status === 'done'
                ? item.completedAt
                : now
              : null,
          updatedAt: now,
        };
      }),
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
    void loadEmailSettings();
  };

  const handleUpdateWorkspace = async (
    slug: string,
    patch: UpsertWorkspaceInput,
  ) => {
    const updated = await updateWorkspaceApi(slug, patch);
    setWorkspaces((prev) =>
      prev.map((w) => (w.slug === updated.slug ? updated : w)),
    );
    void loadEmailSettings();
  };

  const handleDeleteWorkspace = async (slug: string) => {
    await deleteWorkspaceApi(slug);
    setWorkspaces((prev) => prev.filter((w) => w.slug !== slug));
    setItems((prev) => prev.filter((i) => i.workspaceSlug !== slug));
    if (selectedWorkspace === slug) {
      setSelectedWorkspace('all');
    }
    void loadEmailSettings();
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

  const tabCounts = useMemo(() => {
    const active = workspaceScopedItems.filter((i) => i.status !== 'done').length;
    const done = workspaceScopedItems.filter((i) => i.status === 'done').length;
    return { active, done, all: workspaceScopedItems.length };
  }, [workspaceScopedItems]);

  const activeWorkspaceObj =
    selectedWorkspace === 'all' ? null : (workspaceMap.get(selectedWorkspace) ?? null);

  return (
    <AdminAuthGate>
      <div className="liquid-canvas w-full">
        {/* Whisper-Quiet Minimal Header */}
        <header
          className="liquid-glass-header sticky top-0 z-20 border-b"
          style={{
            borderColor: 'var(--border-hairline)',
          }}
        >
          <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 pl-4 pr-[82px] py-3 sm:px-6">
            <BrandLockup size="md" />

            <div
              className="flex items-center gap-2 text-[13px] font-medium sm:gap-3"
              style={{ color: 'var(--text-secondary)' }}
            >
              <button
                type="button"
                onClick={() => setShowClientManager(true)}
                className="cursor-pointer transition-opacity hover:opacity-100"
              >
                Clients
              </button>

              <a
                href={`/?w=${encodeURIComponent(previewSlug)}`}
                onClick={(e) => {
                  e.preventDefault();
                  navigateSpa(`/?w=${encodeURIComponent(previewSlug)}`);
                }}
                className="inline-flex items-center gap-1 transition-opacity hover:opacity-100"
              >
                <span className="sm:hidden">Client</span>
                <span className="hidden sm:inline">Client View</span>
                <ExternalLink size={12} strokeWidth={2.2} />
              </a>

              <button
                type="button"
                onClick={() => {
                  setNotificationsTab('push');
                  setShowNotifications(true);
                }}
                aria-label="Notifications & email settings"
                title={
                  pushEnabled || (emailSettings?.configured && emailSettings?.autoEnabled)
                    ? 'Notifications & email settings (active)'
                    : 'Notifications & email settings'
                }
                className="relative flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-100 active:scale-90"
                style={{
                  backgroundColor: 'var(--glass-subtle)',
                  color:
                    pushEnabled || (emailSettings?.configured && emailSettings?.autoEnabled)
                      ? 'var(--text-primary)'
                      : undefined,
                }}
              >
                {pushEnabled ? <BellRing size={13} /> : <Bell size={13} />}
                {(pushEnabled || (emailSettings?.configured && emailSettings?.autoEnabled)) && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-500 ring-1 ring-white/80 dark:ring-black/80"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => void loadAll()}
                aria-label="Refresh queue"
                title="Refresh"
                className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-opacity hover:opacity-100 active:scale-90"
                style={{ backgroundColor: 'var(--glass-subtle)' }}
              >
                <RefreshCw size={13} className={isLoading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </header>

        <PullToRefreshIndicator state={pull} />

        <main className="mx-auto max-w-3xl space-y-5 px-4 pb-24 pt-5 sm:px-6 sm:py-6">
          {/* Spotlight Unified Command Dock (right-padded on narrow screens to clear Duo cover status pill) */}
          <div className="pr-[68px] sm:pr-0">
            <div className="liquid-glass-card relative z-20 flex items-center gap-2 rounded-full p-1.5 shadow-sm">
            {/* Client Switcher Pill + Dropdown */}
            <div ref={clientMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setClientMenuOpen((v) => !v)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[12px] font-semibold transition-opacity hover:opacity-90 sm:px-3"
                style={{
                  backgroundColor: 'var(--glass-subtle)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--text-primary)',
                }}
                title="Switch client workspace"
              >
                {activeWorkspaceObj?.logoUrl ? (
                  <img
                    src={activeWorkspaceObj.logoUrl}
                    alt=""
                    className="h-4 w-4 shrink-0 rounded-[4px] object-cover"
                  />
                ) : null}
                <span className={activeWorkspaceObj?.logoUrl ? 'hidden max-w-[140px] truncate sm:inline' : 'max-w-[96px] truncate sm:max-w-[140px]'}>
                  {activeWorkspaceObj ? activeWorkspaceObj.name : 'All'}
                </span>
                <ChevronDown size={12} strokeWidth={2.3} className="opacity-65" />
              </button>

              {clientMenuOpen && (
                <div
                  className="liquid-glass-pill animate-row-in absolute left-0 top-11 z-40 w-56 space-y-0.5 rounded-[18px] p-1.5 shadow-xl"
                  style={{
                    backgroundColor: 'var(--glass-surface-strong)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedWorkspace('all');
                      setClientMenuOpen(false);
                    }}
                    className="liquid-glass-row flex w-full cursor-pointer items-center justify-between rounded-[11px] px-2.5 py-1.5 text-[12px] font-semibold"
                    style={{
                      backgroundColor:
                        selectedWorkspace === 'all' ? 'var(--glass-subtle)' : undefined,
                      color:
                        selectedWorkspace === 'all'
                          ? 'var(--text-primary)'
                          : 'var(--text-secondary)',
                    }}
                  >
                    <span>All Clients</span>
                    {selectedWorkspace === 'all' && <Check size={12} strokeWidth={2.5} />}
                  </button>

                  {workspaces.map((ws) => {
                    const active = selectedWorkspace === ws.slug;
                    return (
                      <button
                        key={ws.slug}
                        type="button"
                        onClick={() => {
                          setSelectedWorkspace(ws.slug);
                          setClientMenuOpen(false);
                        }}
                        className="liquid-glass-row flex w-full cursor-pointer items-center justify-between rounded-[11px] px-2.5 py-1.5 text-[12px] font-semibold"
                        style={{
                          backgroundColor: active ? 'var(--glass-subtle)' : undefined,
                          color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                        }}
                      >
                        <span className="inline-flex min-w-0 items-center gap-2">
                          {ws.logoUrl && (
                            <img
                              src={ws.logoUrl}
                              alt=""
                              className="h-4 w-4 shrink-0 rounded-[4px] object-cover"
                            />
                          )}
                          <span className="truncate">{ws.name}</span>
                        </span>
                        {active && <Check size={12} strokeWidth={2.5} />}
                      </button>
                    );
                  })}

                  <div
                    className="my-1"
                    style={{ borderTop: '1px solid var(--glass-divider)' }}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      setClientMenuOpen(false);
                      setShowClientManager(true);
                    }}
                    className="liquid-glass-row flex w-full cursor-pointer items-center gap-2 rounded-[11px] px-2.5 py-1.5 text-[12px] font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Settings2 size={12} strokeWidth={2} />
                    <span>Manage Clients…</span>
                  </button>
                </div>
              )}
            </div>

            {/* Inline Search Input */}
            <div className="flex min-w-0 flex-1 items-center gap-1.5 px-1">
              <Search size={13} className="shrink-0" style={{ color: 'var(--text-tertiary)' }} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tasks…"
                className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:opacity-55"
                style={{ color: 'var(--text-primary)' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="shrink-0 cursor-pointer p-0.5"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            {/* Primary + New Task Button (Desktop inline; Mobile uses thumb-friendly bottom floating pill) */}
            <button
              type="button"
              onClick={() => setShowQuickAdd((v) => !v)}
              aria-label="New task"
              className="hidden shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-transform active:scale-95 sm:inline-flex"
              style={{
                backgroundColor: 'var(--accent-ink)',
                color: 'var(--accent-ink-fg)',
              }}
            >
              <Plus size={14} strokeWidth={2.5} />
              <span>New Task</span>
            </button>
            </div>
          </div>

          {/* Whisper-Quiet Underlined Filter Tabs */}
          <div
            className="flex items-center gap-4 pr-[68px] text-[12.5px] font-semibold sm:gap-5 sm:pr-0"
            style={{ borderBottom: '1px solid var(--glass-divider)' }}
          >
            {(
              [
                { id: 'active', label: `Active (${tabCounts.active})` },
                { id: 'done', label: `Shipped (${tabCounts.done})` },
                { id: 'all', label: `All (${tabCounts.all})` },
              ] as { id: StatusFilter; label: string }[]
            ).map((tab) => {
              const active = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className="-mb-px cursor-pointer pb-2.5 transition-colors"
                  style={{
                    color: active ? 'var(--text-primary)' : 'var(--text-tertiary)',
                    borderBottom: active
                      ? '2px solid var(--text-primary)'
                      : '2px solid transparent',
                  }}
                >
                  {tab.label}
                </button>
              );
            })}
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
                        onEmailUpdate={(targetItem) =>
                          setEmailModalTarget({
                            workspace: workspaceMap.get(targetItem.workspaceSlug) ?? {
                              slug: targetItem.workspaceSlug,
                              name: targetItem.workspaceSlug,
                            },
                            item: targetItem,
                          })
                        }
                        autoExpand={focusedItemId === item.id}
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

        {/* Floating Bottom-Right "+ New Task" Pill on Mobile / iPhone Duo Cover Screen */}
        <button
          type="button"
          onClick={() => {
            setShowQuickAdd((v) => !v);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="fixed right-4 z-30 inline-flex cursor-pointer items-center gap-1.5 rounded-full px-4 py-2.5 text-[13px] font-semibold shadow-xl transition-transform active:scale-95 sm:hidden"
          style={{
            bottom: 'max(env(safe-area-inset-bottom), 18px)',
            backgroundColor: 'var(--accent-ink)',
            color: 'var(--accent-ink-fg)',
          }}
        >
          <Plus size={15} strokeWidth={2.5} />
          <span>{showQuickAdd ? 'Close' : 'New Task'}</span>
        </button>

        <ClientManagerModal
          open={showClientManager}
          workspaces={enrichedWorkspaces}
          emailSettings={emailSettings}
          onOpenEmailSettings={() => {
            setShowClientManager(false);
            setNotificationsTab('email');
            setShowNotifications(true);
            void loadEmailSettings();
          }}
          onEmailClientDigest={(ws) => {
            setShowClientManager(false);
            setEmailModalTarget({ workspace: ws, item: null });
          }}
          onClose={() => setShowClientManager(false)}
          onCreate={handleCreateWorkspace}
          onUpdate={handleUpdateWorkspace}
          onDelete={handleDeleteWorkspace}
        />

        <PushNotificationModal
          open={showNotifications}
          initialTab={notificationsTab}
          emailSettings={emailSettings}
          emailSettingsLoading={emailSettingsLoading}
          onEmailSettingsChange={setEmailSettings}
          onClose={() => {
            setShowNotifications(false);
            void refreshPushEnabled();
          }}
          onStatusChange={setPushEnabled}
        />

        <EmailUpdateModal
          open={Boolean(emailModalTarget)}
          workspace={emailModalTarget?.workspace ?? null}
          item={emailModalTarget?.item ?? null}
          workspaceItems={
            emailModalTarget
              ? items.filter((i) => i.workspaceSlug === emailModalTarget.workspace.slug)
              : []
          }
          emailSettings={emailSettings}
          onClose={() => setEmailModalTarget(null)}
          onOpenEmailSettings={() => {
            setNotificationsTab('email');
            setShowNotifications(true);
            void loadEmailSettings();
          }}
          onSentItem={(updatedItem) => {
            setItems((prev) =>
              prev.map((i) => (i.id === updatedItem.id ? updatedItem : i)),
            );
            void loadEmailSettings();
          }}
          onRecipientsSaved={() => {
            void loadEmailSettings();
          }}
        />
      </div>
    </AdminAuthGate>
  );
};
