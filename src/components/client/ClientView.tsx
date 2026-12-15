import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Moon, Sun } from 'lucide-react';
import { addTaskNote, fetchQueue, removeItem, reorderQueueItems, submitIntake } from '../../lib/api';
import type { ThemeMode } from '../../lib/useTheme';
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
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pullStartYRef = useRef<number | null>(null);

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
    return buildingNow[0] ?? upNext[0] ?? done[0] ?? null;
  }, [selectedItem, activeTab, buildingNow, upNext, done]);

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

  const handleTouchStartPull = (e: React.TouchEvent<HTMLDivElement>) => {
    if (window.scrollY <= 0 && !selectedItemId) {
      pullStartYRef.current = e.touches[0].clientY;
    } else {
      pullStartYRef.current = null;
    }
  };

  const handleTouchMovePull = (e: React.TouchEvent<HTMLDivElement>) => {
    if (pullStartYRef.current === null || isRefreshing) return;
    const dy = e.touches[0].clientY - pullStartYRef.current;
    if (dy > 0 && window.scrollY <= 0) {
      setPullDistance(Math.min(72, dy * 0.45));
    } else {
      setPullDistance(0);
    }
  };

  const handleTouchEndPull = async () => {
    pullStartYRef.current = null;
    if (pullDistance >= 52 && !isRefreshing) {
      setIsRefreshing(true);
      setPullDistance(44);
      navigator.vibrate?.(10);
      try {
        await loadData();
      } finally {
        setIsRefreshing(false);
        setPullDistance(0);
      }
    } else {
      setPullDistance(0);
    }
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

  const handleAddNote = async (
    itemId: string,
    body: string,
    imageUrl: string | null,
  ) => {
    try {
      const updated = await addTaskNote(itemId, {
        author: 'client',
        authorName: workspace?.name ?? 'Client',
        body,
        imageUrl,
      });
      setItems((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    } catch {
      showToast('Could not send note — try again');
    }
  };

  const handleIntakeSubmit = async (
    rawInput: string,
    screenshotUrl: string | null,
  ) => {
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
    } catch {
      showToast('Could not add item — try again');
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasOpenItems = buildingNow.length > 0 || upNext.length > 0;

  return (
    <div
      className="liquid-canvas w-full"
      onTouchStart={handleTouchStartPull}
      onTouchMove={handleTouchMovePull}
      onTouchEnd={() => void handleTouchEndPull()}
    >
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
            activeTab={activeTab}
            onTabChange={setActiveTab}
          />

          {/* Native Pull-to-Refresh Indicator */}
          {(pullDistance > 6 || isRefreshing) && (
            <div
              className="flex items-center justify-center overflow-hidden transition-all duration-200"
              style={{ height: `${isRefreshing ? 40 : Math.round(pullDistance)}px` }}
            >
              <div
                className="liquid-glass-card inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Loader2
                  size={12}
                  className={isRefreshing ? 'animate-spin' : ''}
                  style={{
                    transform: isRefreshing ? undefined : `rotate(${pullDistance * 4}deg)`,
                  }}
                />
                <span>{isRefreshing ? 'Updating…' : pullDistance >= 52 ? 'Release to refresh' : 'Pull to refresh'}</span>
              </div>
            </div>
          )}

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
                    items={upNext}
                    onOpen={handleOpenItem}
                    onDelete={(item) => void handleDeleteItem(item.id)}
                    onReorder={handleReorder}
                    showSubmittingShimmer={isSubmitting}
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

            {/* Quiet Appearance Switcher at the bottom of the list */}
            <div className="mt-10 flex justify-center">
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

          <InputBar onSubmit={handleIntakeSubmit} isSubmitting={isSubmitting} />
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
        onDeleteItem={handleDeleteItem}
      />
    </div>
  );
};
