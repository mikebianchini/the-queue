import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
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
    <div className="liquid-canvas w-full">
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

      <main className="mx-auto max-w-md px-5 pb-32 pt-4">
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
                onOpen={(item) => setSelectedItemId(item.id)}
              />
              <QueueSection
                label="Up Next"
                mode="queued"
                items={upNext}
                onOpen={(item) => setSelectedItemId(item.id)}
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
            onOpen={(item) => setSelectedItemId(item.id)}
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

      <Toast message={toast} />

      <InputBar onSubmit={handleIntakeSubmit} isSubmitting={isSubmitting} />

      <ItemDetailSheet
        item={selectedItem}
        workspaceName={workspace?.name ?? 'GF Elite'}
        onClose={() => setSelectedItemId(null)}
        onAddNote={handleAddNote}
        onDeleteItem={handleDeleteItem}
      />
    </div>
  );
};
