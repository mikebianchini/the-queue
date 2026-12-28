import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Moon, SlidersHorizontal, Sun } from 'lucide-react';
import { isBuilderUnlocked, navigateSpa } from '../../lib/adminAuth';
import {
  addTaskNote,
  deleteTaskNote,
  fetchQueue,
  patchItem,
  removeItem,
  removeNoteImage,
  reorderQueueItems,
  submitIntake,
  toggleNoteReaction,
  toggleScreenshotReaction,
} from '../../lib/api';
import type { ThemeMode } from '../../lib/useTheme';
import { usePullToRefresh } from '../../lib/usePullToRefresh';
import { PullToRefreshIndicator } from '../PullToRefreshIndicator';
import type { QueueItem, Workspace } from '../../types/queue';
import { ClientHeader, type ClientTab } from './ClientHeader';
import { DoneList } from './DoneList';
import { InputBar } from './InputBar';
import { ItemDetailSheet } from './ItemDetailSheet';
import { QueueSection } from './QueueSection';
import { Toast } from './Toast';

interface ClientViewProps {
  workspaceSlug: string;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export const ClientView: React.FC<ClientViewProps> = ({
  workspaceSlug,
  theme,
  onToggleTheme,
}) => {
  const [activeTab, setActiveTab] = useState<ClientTab>('queue');
  const [items, setItems] = useState<QueueItem[]>([]);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [autoFocusReply, setAutoFocusReply] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const data = await fetchQueue(workspaceSlug);
      setItems(data.items);
      const found = data.workspaces.find((w) => w.slug === workspaceSlug);
      setWorkspace(
        found ?? {
          slug: workspaceSlug,
          name: workspaceSlug.toUpperCase(),
        },
      );
    } finally {
      setIsLoading(false);
    }
  }, [workspaceSlug]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Dynamically load pulled Google Font for this client workspace if configured
  useEffect(() => {
    const href = workspace?.googleFontUrl?.trim();
    if (!href) return;
    const id = 'client-workspace-google-font';
    let link = document.getElementById(id) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    link.href = href;
  }, [workspace?.googleFontUrl]);

  const handlePullRefresh = useCallback(async () => {
    try {
      await loadData();
    } catch {
      showToast('Could not refresh — check your connection');
    }
  }, [loadData, showToast]);

  const pull = usePullToRefresh({
    onRefresh: handlePullRefresh,
    enabled: !selectedItemId,
  });

  const buildingNow = useMemo(
    () => items.filter((item) => item.status === 'building'),
    [items],
  );
  const upNext = useMemo(
    () =>
      items
        .filter((item) => item.status === 'later')
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [items],
  );
  const onHold = useMemo(
    () => items.filter((item) => item.status === 'on_hold'),
    [items],
  );
  const future = useMemo(
    () => items.filter((item) => item.status === 'future'),
    [items],
  );
  const done = useMemo(
    () => items.filter((item) => item.status === 'done'),
    [items],
  );

  const selectedItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? null,
    [items, selectedItemId],
  );

  // For Duo / unfolded split-view, default right pane to the first active item if none chosen yet
  const duoActiveItem = useMemo(() => {
    if (selectedItem) return selectedItem;
    if (activeTab === 'done') return done[0] ?? null;
    return buildingNow[0] ?? upNext[0] ?? onHold[0] ?? future[0] ?? done[0] ?? null;
  }, [selectedItem, activeTab, buildingNow, upNext, onHold, future, done]);

  const handleReorder = async (orderedIds: string[]) => {
    const orderMap = new Map<string, number>();
    orderedIds.forEach((id, idx) => orderMap.set(id, idx));

    setItems((prev) =>
      prev.map((item) => {
        const nextOrder = orderMap.get(item.id);
        return nextOrder !== undefined ? { ...item, sortOrder: nextOrder } : item;
      }),
    );

    try {
      await reorderQueueItems(workspaceSlug, orderedIds);
    } catch {
      void loadData();
    }
  };

  const handleOpenItem = (item: QueueItem, focusReply = false) => {
    setAutoFocusReply(focusReply);
    setSelectedItemId(item.id);
  };

  const handleDeleteItem = async (itemId: string) => {
    setItems((prev) => prev.filter((i) => i.id !== itemId));
    setSelectedItemId(null);
    try {
      await removeItem(itemId);
      showToast('Deleted task');
    } catch {
      void loadData();
      showToast('Could not delete task');
    }
  };

  const handleDeleteNote = async (itemId: string, noteId: string) => {
    try {
      const updated = await deleteTaskNote(itemId, noteId);
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      showToast('Deleted note');
    } catch {
      showToast('Could not delete note');
    }
  };

  const handleRemoveNoteImage = async (itemId: string, noteId: string) => {
    try {
      const updated = await removeNoteImage(itemId, noteId);
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      showToast('Removed image');
    } catch {
      showToast('Could not remove image');
    }
  };

  const handleRemoveScreenshot = async (itemId: string) => {
    try {
      const updated = await patchItem(itemId, { screenshotUrl: null });
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      showToast('Removed image');
    } catch {
      showToast('Could not remove image');
    }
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
              (r) => r.emoji === emoji && r.author === 'client',
            );
            const next =
              idx >= 0
                ? [...current.slice(0, idx), ...current.slice(idx + 1)]
                : [...current, { emoji, author: 'client' as const }];
            return { ...n, reactions: next };
          }),
        };
      }),
    );
    try {
      const updated = await toggleNoteReaction(itemId, noteId, emoji, 'client');
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    } catch {
      await loadData();
    }
  };

  const handleToggleScreenshotReaction = async (itemId: string, emoji: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const current = item.screenshotReactions ?? [];
        const idx = current.findIndex(
          (r) => r.emoji === emoji && r.author === 'client',
        );
        const next =
          idx >= 0
            ? [...current.slice(0, idx), ...current.slice(idx + 1)]
            : [...current, { emoji, author: 'client' as const }];
        return { ...item, screenshotReactions: next };
      }),
    );
    try {
      const updated = await toggleScreenshotReaction(itemId, emoji, 'client');
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    } catch {
      await loadData();
    }
  };

  const handleAddNote = async (
    itemId: string,
    body: string,
    imageUrl: string | null,
  ): Promise<boolean> => {
    try {
      const updated = await addTaskNote(itemId, {
        author: 'client',
        authorName: workspace?.name ?? 'Client',
        body,
        imageUrl,
      });
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      return true;
    } catch {
      showToast('Could not send note — try again');
      return false;
    }
  };

  const handleIntakeSubmit = async (
    rawInput: string,
    screenshotUrl: string | null,
  ): Promise<boolean> => {
    setIsSubmitting(true);
    try {
      const result = await submitIntake({
        workspaceSlug,
        rawInput,
        screenshotUrl,
      });

      if (result.created.length > 0) {
        setItems((prev) => [...result.created, ...prev]);
        setActiveTab('queue');
      }

      if (result.created.length > 0 && result.skippedDuplicates > 0) {
        showToast(
          `Added ${result.created.length} ${result.created.length === 1 ? 'item' : 'items'} · skipped ${result.skippedDuplicates} duplicate`,
        );
      } else if (result.created.length > 0) {
        showToast(
          `Added ${result.created.length} ${result.created.length === 1 ? 'item' : 'items'} to The Queue`,
        );
      } else if (result.skippedDuplicates > 0) {
        showToast('Already in The Queue');
      }
      return true;
    } catch {
      showToast('Could not add item — try again');
      return false;
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasOpenItems =
    buildingNow.length > 0 ||
    upNext.length > 0 ||
    onHold.length > 0 ||
    future.length > 0;

  return (
    <div className="liquid-canvas w-full">
      <div className="duo-shell">
        {/* Left Pane (full screen when folded, left screen on iPhone Duo / unfolded) */}
        <div className="duo-list-pane flex flex-col">
          <ClientHeader
            workspaceName={workspace?.name ?? 'GF Elite'}
            workspaceLogoUrl={workspace?.logoUrl}
            workspaceTitleFont={
              workspace?.titleFont ??
              (workspaceSlug === 'gfuchselite' ? 'Allo' : undefined)
            }
            workspaceAccentColor={workspace?.accentColor}
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />

          {/* Native Pull-to-Refresh Indicator */}
          <PullToRefreshIndicator state={pull} />

          <main className="mx-auto w-full max-w-md flex-1 px-5 pb-32 pt-4 md:pb-10">
            {isLoading ? (
              <div className="space-y-3 pt-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="liquid-glass-card h-[56px] animate-pulse rounded-[20px]"
                  />
                ))}
              </div>
            ) : activeTab === 'queue' ? (
              hasOpenItems || isSubmitting ? (
                <div className="space-y-7">
                  <QueueSection
                    label="Building Now"
                    mode="building"
                    items={buildingNow}
                    onOpen={handleOpenItem}
                  />
                  <QueueSection
                    label="Up Next"
                    mode="queued"
                    statusIcon="later"
                    items={upNext}
                    selectedItemId={duoActiveItem?.id ?? null}
                    onOpen={handleOpenItem}
                    onDelete={(item) => void handleDeleteItem(item.id)}
                    onReorder={handleReorder}
                    showSubmittingShimmer={isSubmitting}
                  />
                  <QueueSection
                    label="On Hold"
                    mode="queued"
                    statusIcon="on_hold"
                    items={onHold}
                    selectedItemId={duoActiveItem?.id ?? null}
                    onOpen={handleOpenItem}
                    onDelete={(item) => void handleDeleteItem(item.id)}
                  />
                  <QueueSection
                    label="Future"
                    mode="queued"
                    statusIcon="future"
                    items={future}
                    selectedItemId={duoActiveItem?.id ?? null}
                    onOpen={handleOpenItem}
                    onDelete={(item) => void handleDeleteItem(item.id)}
                  />
                </div>
              ) : (
                <div className="py-20 text-center">
                  <p className="text-[15px]" style={{ color: 'var(--text-tertiary)' }}>
                    Your queue is clear. Drop a note below anytime.
                  </p>
                </div>
              )
            ) : (
              <DoneList
                items={done}
                onOpen={(item) => handleOpenItem(item)}
              />
            )}

            {/* Quiet Footer Controls: Appearance + Builder Admin switch */}
            <div className="mt-10 flex items-center justify-center gap-2">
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

              {isBuilderUnlocked() && (
                <a
                  href="/admin"
                  onClick={(e) => {
                    e.preventDefault();
                    navigateSpa('/admin');
                  }}
                  className="liquid-glass-card inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-medium opacity-75 transition-opacity hover:opacity-100 active:scale-95"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <SlidersHorizontal size={12} strokeWidth={2} />
                  <span>Admin</span>
                </a>
              )}
            </div>
          </main>

          <InputBar onSubmit={handleIntakeSubmit} onImageError={showToast} isSubmitting={isSubmitting} />
        </div>

        {/* Right Pane (visible on unfolded iPhone Duo / Foldable / iPad & Desktop) */}
        <aside className="duo-detail-pane">
          <ItemDetailSheet
            variant="pane"
            item={duoActiveItem}
            workspaceName={workspace?.name ?? 'GF Elite'}
            autoFocusReply={autoFocusReply}
            onClose={() => {
              setSelectedItemId(null);
              setAutoFocusReply(false);
            }}
            onAddNote={handleAddNote}
            onImageError={showToast}
            onDeleteNote={handleDeleteNote}
            onRemoveNoteImage={handleRemoveNoteImage}
            onRemoveScreenshot={handleRemoveScreenshot}
            onToggleNoteReaction={handleToggleNoteReaction}
            onToggleScreenshotReaction={handleToggleScreenshotReaction}
            onDeleteItem={handleDeleteItem}
          />
        </aside>
      </div>

      <Toast message={toast} />

      {/* Mobile / Folded Slide-Up Sheet */}
      <ItemDetailSheet
        variant="sheet"
        item={selectedItem}
        workspaceName={workspace?.name ?? 'GF Elite'}
        autoFocusReply={autoFocusReply}
        onClose={() => {
          setSelectedItemId(null);
          setAutoFocusReply(false);
        }}
        onAddNote={handleAddNote}
        onImageError={showToast}
        onDeleteNote={handleDeleteNote}
        onRemoveNoteImage={handleRemoveNoteImage}
        onRemoveScreenshot={handleRemoveScreenshot}
        onToggleNoteReaction={handleToggleNoteReaction}
        onToggleScreenshotReaction={handleToggleScreenshotReaction}
        onDeleteItem={handleDeleteItem}
      />
    </div>
  );
};
