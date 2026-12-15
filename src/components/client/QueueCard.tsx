import React from 'react';
import { ChevronRight, GripVertical, MessageCircle } from 'lucide-react';
import { ItemIconBadge } from '../../lib/itemIcon';
import type { QueueItem } from '../../types/queue';

interface QueueCardProps {
  item: QueueItem;
  mode: 'building' | 'queued';
  onOpen: (item: QueueItem) => void;
  isDragging?: boolean;
  onDragHandlePointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
}

export const QueueCard: React.FC<QueueCardProps> = ({
  item,
  mode,
  onOpen,
  isDragging = false,
  onDragHandlePointerDown,
}) => {
  const isBuilding = mode === 'building';
  const noteCount = item.notes?.length ?? 0;

  // Building Now: Elevated Liquid Glass hero focal card
  if (isBuilding) {
    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onOpen(item)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(item);
          }
        }}
        className="liquid-glass-hero animate-row-in group w-full cursor-pointer rounded-[24px] px-4 py-4 text-left active:scale-[0.985]"
      >
        <div className="mb-2 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center">
              <span
                className="animate-emerald-ping absolute inline-flex h-full w-full rounded-full"
                style={{ backgroundColor: '#10B981' }}
              />
              <span
                className="relative inline-flex h-2 w-2 rounded-full"
                style={{
                  backgroundColor: '#10B981',
                  boxShadow: '0 0 10px rgba(16, 185, 129, 0.65)',
                }}
              />
            </span>
            <span
              className="text-[11px] font-semibold tracking-[0.02em]"
              style={{ color: '#10B981' }}
            >
              In progress
            </span>
          </div>

          <div className="flex items-center gap-2">
            {noteCount > 0 && (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium tabular-nums"
                style={{ color: 'var(--text-tertiary)' }}
              >
                <MessageCircle size={12} strokeWidth={2} />
                {noteCount}
              </span>
            )}
            <ChevronRight
              size={15}
              strokeWidth={2}
              className="opacity-45 transition-transform duration-150 group-hover:translate-x-0.5"
              style={{ color: 'var(--text-secondary)' }}
            />
          </div>
        </div>

        <div className="flex items-start gap-3">
          <ItemIconBadge item={item} size="md" />
          <div className="min-w-0 flex-1">
            <div
              className="text-[16px] font-semibold leading-snug tracking-[-0.018em]"
              style={{ color: 'var(--text-primary)' }}
            >
              {item.title}
            </div>

            {item.description && (
              <p
                className="mt-1 line-clamp-1 text-[13px] leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {item.description}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Up Next / Queued: Ultra-clean draggable row inside iOS Grouped Liquid Glass container
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => {
        if (!isDragging) onOpen(item);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(item);
        }
      }}
      className={`liquid-glass-row group flex min-h-[56px] w-full cursor-pointer select-none items-center justify-between gap-2.5 py-3.5 pl-2.5 pr-4 text-left ${
        isDragging ? 'rounded-[16px]' : 'active:scale-[0.992]'
      }`}
      style={
        isDragging
          ? {
              backgroundColor: 'var(--glass-surface-strong)',
              boxShadow: 'var(--glass-pill-shadow)',
            }
          : undefined
      }
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        {onDragHandlePointerDown && (
          <button
            type="button"
            aria-label="Drag to reorder"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={onDragHandlePointerDown}
            style={{ touchAction: 'none', color: 'var(--text-tertiary)' }}
            className="-mr-1 flex h-8 w-6 shrink-0 cursor-grab items-center justify-center rounded-lg opacity-45 transition-opacity hover:opacity-85 active:cursor-grabbing active:opacity-100"
          >
            <GripVertical size={15} strokeWidth={2} />
          </button>
        )}

        <ItemIconBadge item={item} size="sm" />

        <span
          className="min-w-0 flex-1 truncate text-[15px] font-medium leading-[1.35] tracking-[-0.014em]"
          style={{ color: 'var(--text-primary)' }}
        >
          {item.title}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {noteCount > 0 && (
          <span
            className="inline-flex items-center gap-1 text-[11px] font-medium tabular-nums opacity-75"
            style={{ color: 'var(--text-tertiary)' }}
            title="Conversation notes"
          >
            <MessageCircle size={12} strokeWidth={2} />
            {noteCount}
          </span>
        )}
        <ChevronRight
          size={15}
          strokeWidth={2}
          className="opacity-35 transition-transform duration-150 group-hover:translate-x-0.5"
          style={{ color: 'var(--text-secondary)' }}
        />
      </div>
    </div>
  );
};
