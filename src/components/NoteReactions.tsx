import { useEffect, useRef, useState } from 'react';
import { SmilePlus } from 'lucide-react';
import type { NoteAuthor, NoteReaction } from '../types/queue';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '👀', '✅'] as const;

interface NoteReactionsProps {
  reactions?: NoteReaction[];
  currentAuthor: NoteAuthor;
  align: 'left' | 'right';
  /** When true, floats as an iMessage-style Tapback badge anchored directly onto the image corner */
  overlay?: boolean;
  onToggle: (emoji: string) => void | Promise<void>;
}

export function NoteReactionBadges({
  reactions = [],
  currentAuthor,
  align,
  overlay = false,
  onToggle,
}: NoteReactionsProps) {
  if (reactions.length === 0) return null;

  const grouped = new Map<
    string,
    { count: number; reactedByMe: boolean; authors: Set<NoteAuthor> }
  >();
  for (const r of reactions) {
    const prev = grouped.get(r.emoji) ?? {
      count: 0,
      reactedByMe: false,
      authors: new Set<NoteAuthor>(),
    };
    prev.authors.add(r.author);
    grouped.set(r.emoji, {
      count: prev.count + 1,
      reactedByMe: prev.reactedByMe || r.author === currentAuthor,
      authors: prev.authors,
    });
  }

  return (
    <div
      className={
        overlay
          ? `flex flex-wrap items-center gap-1 ${
              align === 'right' ? 'justify-end' : 'justify-start'
            }`
          : `-mt-1.5 flex flex-wrap items-center gap-1 px-1 ${
              align === 'right' ? 'justify-end' : 'justify-start'
            }`
      }
    >
      {Array.from(grouped.entries()).map(([emoji, info]) => {
        const who = Array.from(info.authors)
          .map((a) => (a === currentAuthor ? 'You' : a === 'builder' ? 'Mike' : 'Client'))
          .join(' & ');
        return (
          <button
            key={emoji}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void onToggle(emoji);
            }}
            title={`${who} reacted ${emoji} · Click to toggle`}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full leading-none backdrop-blur-md transition-transform active:scale-90 ${
              overlay
                ? 'px-2 py-1 text-[13px] shadow-md ring-2 ring-white/90 dark:ring-zinc-900'
                : 'px-2 py-0.5 text-[12px] shadow-sm'
            }`}
            style={
              info.reactedByMe
                ? {
                    backgroundColor: '#0A84FF',
                    border: '1px solid rgba(255, 255, 255, 0.25)',
                    color: '#FFFFFF',
                  }
                : {
                    backgroundColor: 'var(--glass-surface-strong)',
                    border: '1px solid var(--border-hairline)',
                    color: 'var(--text-primary)',
                  }
            }
          >
            <span>{emoji}</span>
            {info.count > 1 && (
              <span className="text-[10px] font-semibold tabular-nums">{info.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}

interface NoteReactionPickerProps {
  reactions?: NoteReaction[];
  currentAuthor: NoteAuthor;
  align: 'left' | 'right';
  /** 'overlay' renders as a frosted circular button suited for image corners */
  variant?: 'inline' | 'overlay';
  onToggle: (emoji: string) => void | Promise<void>;
}

export function NoteReactionPicker({
  reactions = [],
  currentAuthor,
  align,
  variant = 'inline',
  onToggle,
}: NoteReactionPickerProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  return (
    <div ref={wrapRef} className="relative inline-flex items-center">
      <button
        type="button"
        aria-label="React to image or note"
        title="React"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className={
          variant === 'overlay'
            ? 'flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-md transition-colors hover:bg-sky-500'
            : 'cursor-pointer opacity-50 transition-opacity hover:opacity-100'
        }
        style={variant === 'inline' ? { color: 'var(--text-tertiary)' } : undefined}
      >
        <SmilePlus size={variant === 'overlay' ? 13 : 12} strokeWidth={2} />
      </button>

      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`liquid-glass-pill animate-row-in absolute z-40 flex items-center gap-0.5 rounded-full px-1.5 py-1 shadow-xl ${
            variant === 'overlay' ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
          } ${align === 'right' ? 'right-0' : 'left-0'}`}
          style={{
            backgroundColor: 'var(--glass-surface-strong)',
            border: '1px solid var(--border-hairline)',
          }}
        >
          {QUICK_REACTIONS.map((emoji) => {
            const active = reactions.some(
              (r) => r.emoji === emoji && r.author === currentAuthor,
            );
            return (
              <button
                key={emoji}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                  void onToggle(emoji);
                }}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[15px] transition-transform hover:scale-125 active:scale-95"
                style={
                  active
                    ? { backgroundColor: 'rgba(10, 132, 255, 0.22)' }
                    : undefined
                }
              >
                {emoji}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface QuickReactionBarProps {
  reactions?: NoteReaction[];
  currentAuthor: NoteAuthor;
  onToggle: (emoji: string) => void | Promise<void>;
}

/** Floating Liquid Glass Tapback bar for the full-screen image lightbox */
export function QuickReactionBar({
  reactions = [],
  currentAuthor,
  onToggle,
}: QuickReactionBarProps) {
  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1.5 backdrop-blur-xl ring-1 ring-white/20"
    >
      {QUICK_REACTIONS.map((emoji) => {
        const active = reactions.some(
          (r) => r.emoji === emoji && r.author === currentAuthor,
        );
        return (
          <button
            key={emoji}
            type="button"
            onClick={() => void onToggle(emoji)}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[18px] transition-transform hover:scale-125 active:scale-95"
            style={
              active
                ? {
                    backgroundColor: '#0A84FF',
                    boxShadow: '0 2px 8px rgba(10, 132, 255, 0.5)',
                  }
                : undefined
            }
          >
            {emoji}
          </button>
        );
      })}
    </div>
  );
}
