import React, { useEffect, useRef, useState } from 'react';
import { STATUS_META } from '../../lib/taskMeta';
import type { ItemStatus, QueueItem } from '../../types/queue';
import { StatusIcon } from '../TaskMetaIcons';
import { QueueCard } from './QueueCard';

interface QueueSectionProps {
  label: string;
  mode: 'building' | 'queued';
  statusIcon?: ItemStatus;
  items: QueueItem[];
  selectedItemId?: string | null;
  onOpen: (item: QueueItem, focusReply?: boolean) => void;
  onDelete?: (item: QueueItem) => void;
  onReorder?: (orderedIds: string[]) => void;
  showSubmittingShimmer?: boolean;
}

export const QueueSection: React.FC<QueueSectionProps> = ({
  label,
  mode,
  statusIcon,
  items,
  selectedItemId = null,
  onOpen,
  onDelete,
  onReorder,
  showSubmittingShimmer = false,
}) => {
  const [localItems, setLocalItems] = useState<QueueItem[]>(items);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);

  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dragStateRef = useRef<{
    id: string;
    lastY: number;
    didMove: boolean;
    currentOrder: QueueItem[];
  } | null>(null);

  useEffect(() => {
    if (!dragId) {
      setLocalItems(items);
    }
  }, [items, dragId]);

  const handlePointerDown = (
    itemId: string,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (!onReorder || localItems.length < 2) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    dragStateRef.current = {
      id: itemId,
      lastY: e.clientY,
      didMove: false,
      currentOrder: [...localItems],
    };
    setDragId(itemId);
    setDragOffsetY(0);
  };

  useEffect(() => {
    if (!dragId) return;

    const handlePointerMove = (e: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state) return;

      const delta = e.clientY - state.lastY;
      setDragOffsetY(delta);

      const list = state.currentOrder;
      const fromIndex = list.findIndex((i) => i.id === state.id);
      if (fromIndex === -1) return;

      // Check swap upward
      if (fromIndex > 0) {
        const prevItem = list[fromIndex - 1];
        const prevEl = rowRefs.current.get(prevItem.id);
        if (prevEl) {
          const rect = prevEl.getBoundingClientRect();
          if (e.clientY < rect.top + rect.height * 0.55) {
            const next = [...list];
            [next[fromIndex - 1], next[fromIndex]] = [
              next[fromIndex],
              next[fromIndex - 1],
            ];
            state.currentOrder = next;
            state.lastY = e.clientY;
            state.didMove = true;
            setLocalItems(next);
            setDragOffsetY(0);
            return;
          }
        }
      }

      // Check swap downward
      if (fromIndex < list.length - 1) {
        const nextItem = list[fromIndex + 1];
        const nextEl = rowRefs.current.get(nextItem.id);
        if (nextEl) {
          const rect = nextEl.getBoundingClientRect();
          if (e.clientY > rect.top + rect.height * 0.45) {
            const next = [...list];
            [next[fromIndex + 1], next[fromIndex]] = [
              next[fromIndex],
              next[fromIndex + 1],
            ];
            state.currentOrder = next;
            state.lastY = e.clientY;
            state.didMove = true;
            setLocalItems(next);
            setDragOffsetY(0);
          }
        }
      }
    };

    const finishDrag = () => {
      const state = dragStateRef.current;
      dragStateRef.current = null;
      setDragId(null);
      setDragOffsetY(0);

      if (state?.didMove && onReorder) {
        onReorder(state.currentOrder.map((i) => i.id));
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
    };
  }, [dragId, onReorder]);

  if (localItems.length === 0 && !showSubmittingShimmer) return null;

  const isBuilding = mode === 'building';

  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between px-1.5">
        <div className="flex items-center gap-1.5">
          <span
            className={
              STATUS_META[statusIcon ?? (isBuilding ? 'building' : 'later')].textClass
            }
          >
            <StatusIcon status={statusIcon ?? (isBuilding ? 'building' : 'later')} size={12} />
          </span>
          <h2
            className="text-[11px] font-semibold uppercase tracking-[0.07em]"
            style={{ color: 'var(--text-tertiary)' }}
          >
            {label}
          </h2>
        </div>
        {!isBuilding && localItems.length > 0 && (
          <span
            className="liquid-glass-card rounded-full px-2.5 py-0.5 text-[11px] font-semibold tabular-nums"
            style={{ color: 'var(--text-secondary)' }}
          >
            {localItems.length} {localItems.length === 1 ? 'item' : 'items'}
          </span>
        )}
      </div>

      {isBuilding ? (
        <div className="space-y-3">
          {localItems.map((item) => (
            <QueueCard key={item.id} item={item} mode={mode} onOpen={onOpen} />
          ))}
        </div>
      ) : (
        <div className="liquid-glass-group rounded-[22px]">
          {showSubmittingShimmer && (
            <div
              className="animate-shimmer flex min-h-[56px] items-center gap-3 px-4 py-3.5"
              style={{
                borderBottom:
                  localItems.length > 0
                    ? '1px solid var(--glass-divider)'
                    : undefined,
              }}
            >
              <span
                className="h-2 w-2 shrink-0 animate-pulse rounded-full"
                style={{ backgroundColor: '#10B981' }}
              />
              <span
                className="text-[14px] font-medium"
                style={{ color: 'var(--text-secondary)' }}
              >
                Organizing your note…
              </span>
            </div>
          )}

          {localItems.map((item, idx) => {
            const isDragging = dragId === item.id;
            return (
              <div
                key={item.id}
                ref={(el) => {
                  if (el) rowRefs.current.set(item.id, el);
                  else rowRefs.current.delete(item.id);
                }}
                className="relative"
                style={
                  isDragging
                    ? {
                        zIndex: 20,
                        transform: `translate3d(0, ${dragOffsetY}px, 0) scale(1.015)`,
                        transition: 'none',
                      }
                    : {
                        zIndex: 1,
                        transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                      }
                }
              >
                {idx > 0 && !isDragging && (
                  <div
                    className="mx-4 h-px"
                    style={{ backgroundColor: 'var(--glass-divider)' }}
                  />
                )}
                <QueueCard
                  item={item}
                  mode={mode}
                  isSelected={selectedItemId === item.id}
                  onOpen={onOpen}
                  onDelete={onDelete}
                  isDragging={isDragging}
                  onDragHandlePointerDown={
                    onReorder && localItems.length > 1
                      ? (e) => handlePointerDown(item.id, e)
                      : undefined
                  }
                />
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
