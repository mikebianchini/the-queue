import React, { useRef, useState } from 'react';
import {
  ChevronRight,
  Clock,
  GripVertical,
  Image as ImageIcon,
  MessageCircle,
  Trash2,
} from 'lucide-react';
import { ItemIconBadge } from '../../lib/itemIcon';
import type { QueueItem } from '../../types/queue';

interface QueueCardProps {
  item: QueueItem;
  mode: 'building' | 'queued';
  isSelected?: boolean;
  onOpen: (item: QueueItem, focusReply?: boolean) => void;
  onDelete?: (item: QueueItem) => void;
  isDragging?: boolean;
  onDragHandlePointerDown?: (e: React.PointerEvent<HTMLButtonElement>) => void;
}

function formatShortAge(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const SWIPE_ACTION_WIDTH = 132;

export const QueueCard: React.FC<QueueCardProps> = ({
  item,
  mode,
  isSelected = false,
  onOpen,
  onDelete,
  isDragging = false,
  onDragHandlePointerDown,
}) => {
  const isBuilding = mode === 'building';
  const notes = item.notes ?? [];
  const noteCount = notes.length;
  const lastNote = noteCount > 0 ? notes[noteCount - 1] : null;
  const builderReplied = lastNote?.author === 'builder';
  const hasAnyImage = Boolean(item.screenshotUrl || notes.some((n) => n.imageUrl));

  // Native iOS swipe-left state for Up Next rows
  const [swipeX, setSwipeX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number; baseOffset: number; locked: 'h' | 'v' | null } | null>(null);
  const swipedRecentlyRef = useRef(false);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isBuilding || isDragging) return;
    const t = e.touches[0];
    swipeStartRef.current = {
      x: t.clientX,
      y: t.clientY,
      baseOffset: swipeX,
      locked: null,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = swipeStartRef.current;
    if (!start || isDragging) return;
    const t = e.touches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        start.locked = 'h';
        setIsSwiping(true);
      } else if (Math.abs(dy) > 10) {
        start.locked = 'v';
        return;
      } else {
        return;
      }
    }

    if (start.locked === 'h') {
      const next = Math.max(-SWIPE_ACTION_WIDTH - 16, Math.min(0, start.baseOffset + dx));
      setSwipeX(next);
      swipedRecentlyRef.current = true;
    }
  };

  const handleTouchEnd = () => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    setIsSwiping(false);
    if (!start || start.locked !== 'h') return;

    if (swipeX < -SWIPE_ACTION_WIDTH * 0.45) {
      setSwipeX(-SWIPE_ACTION_WIDTH);
      navigator.vibrate?.(8);
    } else {
      setSwipeX(0);
    }
    window.setTimeout(() => {
      swipedRecentlyRef.current = false;
    }, 150);
  };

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
        className="liquid-glass-hero animate-row-in group w-full cursor-pointer rounded-[24px] p-5 text-left active:scale-[0.985]"
      >
        <div className="mb-3.5 flex items-center justify-between">
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/12 px-3 py-1">
            <span className="relative flex h-2 w-2 shrink-0 items-center justify-center">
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
              className="text-[11px] font-bold uppercase tracking-[0.06em]"
              style={{ color: '#10B981' }}
            >
              Building Now
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <span
              className="text-[11px] font-medium tabular-nums"
              style={{ color: 'var(--text-tertiary)' }}
            >
              {formatShortAge(item.updatedAt)}
            </span>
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
              className="text-[18px] font-bold leading-snug tracking-[-0.022em]"
              style={{ color: 'var(--text-primary)' }}
            >
              {item.title}
            </div>

            {(item.notesText?.trim() || item.description) && (
              <p
                className="mt-1 line-clamp-2 text-[13px] leading-relaxed"
                style={{ color: 'var(--text-secondary)' }}
              >
                {item.notesText?.trim() || item.description}
              </p>
            )}
          </div>
        </div>

        {/* Live Latest Note Snippet inside Hero Card */}
        {lastNote && (
          <div
            className="mt-3.5 flex items-start gap-2.5 rounded-[16px] px-3.5 py-2.5"
            style={{
              backgroundColor: 'var(--glass-subtle)',
              border: '1px solid var(--border-hairline)',
            }}
          >
            <span
              className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold"
              style={{
                backgroundColor: builderReplied ? 'rgba(16, 185, 129, 0.16)' : 'var(--glass-surface-strong)',
                color: builderReplied ? '#10B981' : 'var(--text-secondary)',
              }}
            >
              {lastNote.authorName.slice(0, 1).toUpperCase()}
            </span>
            <p
              className="line-clamp-2 text-[13px] leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                {lastNote.authorName}:{' '}
              </span>
              {lastNote.body || 'Attached a photo'}
            </p>
          </div>
        )}
      </div>
    );
  }

  // Up Next / Queued: Native iOS rich row with swipe-left Reply & Delete actions
  const showSwipeTray = swipeX < -2 || isSwiping;

  return (
    <div className="relative overflow-hidden">
      {/* Revealed Native Swipe Actions behind row — mounted only while swiping/open so they never bleed through glass */}
      {showSwipeTray && (
        <div
          className="absolute inset-y-0 right-0 z-0 flex items-stretch"
          style={{ width: `${SWIPE_ACTION_WIDTH}px` }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSwipeX(0);
              onOpen(item, true);
            }}
            className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 bg-sky-500 text-[11px] font-semibold text-white active:opacity-85"
          >
            <MessageCircle size={16} strokeWidth={2.1} />
            <span>Reply</span>
          </button>

          {onDelete && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSwipeX(0);
                onDelete(item);
              }}
              className="flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 bg-rose-500 text-[11px] font-semibold text-white active:opacity-85"
            >
              <Trash2 size={16} strokeWidth={2.1} />
              <span>Delete</span>
            </button>
          )}
        </div>
      )}

      {/* Foreground Draggable + Swipeable Row */}
      <div
        role="button"
        tabIndex={0}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={() => {
          if (isDragging || swipedRecentlyRef.current) return;
          if (swipeX !== 0) {
            setSwipeX(0);
            return;
          }
          onOpen(item);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen(item);
          }
        }}
        className={`liquid-glass-row group relative z-10 flex w-full cursor-pointer select-none items-start justify-between gap-2.5 py-3.5 pl-2 pr-4 text-left ${
          isDragging ? 'rounded-[16px]' : 'active:scale-[0.994]'
        } ${isSelected ? 'duo-row-selected' : ''}`}
        style={{
          backgroundColor: isDragging
            ? 'var(--glass-surface-strong)'
            : showSwipeTray
              ? 'var(--glass-sheet)'
              : 'transparent',
          boxShadow: isDragging ? 'var(--glass-pill-shadow)' : undefined,
          transform: `translate3d(${swipeX}px, 0, 0)`,
          transition: isSwiping
            ? 'none'
            : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          {onDragHandlePointerDown && (
            <button
              type="button"
              aria-label="Drag to reorder"
              data-ptr-ignore
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                setSwipeX(0);
                navigator.vibrate?.(8);
                onDragHandlePointerDown(e);
              }}
              style={{ touchAction: 'none', color: 'var(--text-tertiary)' }}
              className="-mr-1 mt-0.5 flex h-7 w-6 shrink-0 cursor-grab items-center justify-center rounded-lg opacity-40 transition-opacity hover:opacity-85 active:cursor-grabbing active:opacity-100"
            >
              <GripVertical size={15} strokeWidth={2} />
            </button>
          )}

          <div className="mt-0.5">
            <ItemIconBadge item={item} size="sm" />
          </div>

          <div className="min-w-0 flex-1">
            <div
              className="line-clamp-2 text-[15px] font-semibold leading-[1.32] tracking-[-0.015em]"
              style={{ color: 'var(--text-primary)' }}
            >
              {item.title}
            </div>

            {(item.notesText?.trim() || item.description) && (
              <p
                className="mt-0.5 line-clamp-1 text-[13px] leading-snug"
                style={{ color: 'var(--text-secondary)' }}
              >
                {item.notesText?.trim() || item.description}
              </p>
            )}

            <div className="mt-1.5 flex flex-wrap items-center gap-2.5 text-[11px] font-medium">
              <span
                className="inline-flex items-center gap-1 tabular-nums"
                style={{ color: 'var(--text-tertiary)' }}
              >
                <Clock size={11} strokeWidth={2} />
                {formatShortAge(item.updatedAt)}
              </span>

              {noteCount > 0 && (
                <span
                  className="inline-flex items-center gap-1 tabular-nums"
                  style={{ color: builderReplied ? '#10B981' : 'var(--text-tertiary)' }}
                >
                  <MessageCircle size={11} strokeWidth={2.1} />
                  {builderReplied
                    ? `${lastNote.authorName} replied`
                    : `${noteCount} ${noteCount === 1 ? 'note' : 'notes'}`}
                </span>
              )}

              {hasAnyImage && (
                <span
                  className="inline-flex items-center gap-1"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  <ImageIcon size={11} strokeWidth={2} />
                  Photo
                </span>
              )}
            </div>
          </div>
        </div>

        <ChevronRight
          size={15}
          strokeWidth={2}
          className="mt-1.5 shrink-0 opacity-35 transition-transform duration-150 group-hover:translate-x-0.5"
          style={{ color: 'var(--text-secondary)' }}
        />
      </div>
    </div>
  );
};
