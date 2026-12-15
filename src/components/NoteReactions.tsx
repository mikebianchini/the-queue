import { useEffect, useRef, useState } from 'react';
import { SmilePlus } from 'lucide-react';
import type { NoteAuthor, NoteReaction } from '../types/queue';

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '👀', '✅'] as const;

interface NoteReactionsProps {
  reactions?: NoteReaction[];
  currentAuthor: NoteAuthor;
  align: 'left' | 'right';
  onToggle: (emoji: string) => void | Promise<void>;
}

export function NoteReactionBadges({
  reactions = [],
  currentAuthor,
  align,
  onToggle,
}: NoteReactionsProps) {
  if (reactions.length === 0) return null;

  const grouped = new Map<string, { count: number; reactedByMe: boolean }>();
  for (const r of reactions) {
    const prev = grouped.get(r.emoji) ?? { count: 0, reactedByMe: false };
    grouped.set(r.emoji, {
      count: prev.count + 1,
      reactedByMe: prev.reactedByMe || r.author === currentAuthor,
    });
  }

  return (
    <div
      className={`-mt-1.5 flex flex-wrap items-center gap-1 px-1 ${
        align === 'right' ? 'justify-end' : 'justify-start'
      }`}
    >
      {Array.from(grouped.entries()).map(([emoji, info]) => (
        <button
          key={emoji}
          type="button"
          onClick={() => void onToggle(emoji)}
          title={info.reactedByMe ? `Remove ${emoji} reaction` : `React with ${emoji}`}
          className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2 py-0.5 text-[12px] leading-none shadow-sm backdrop-blur-md transition-transform active:scale-90"
          style={
            info.reactedByMe
              ? {
                  backgroundColor: 'rgba(16, 185, 129, 0.16)',
                  border: '1px solid rgba(16, 185, 129, 0.45)',
                  color: 'var(--text-primary)',
                }
              : {
                  backgroundColor: 'var(--glass-surface-strong)',
                  border: '1px solid var(--border-hairline)',
                  color: 'var(--text-secondary)',
                }
          }
        >
          <span>{emoji}</span>
          {info.count > 1 && (
            <span className="text-[10px] font-semibold tabular-nums">{info.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

interface NoteReactionPickerProps {
  reactions?: NoteReaction[];
  currentAuthor: NoteAuthor;
  align: 'left' | 'right';
  onToggle: (emoji: string) => void | Promise<void>;
}

export function NoteReactionPicker({
  reactions = [],
  currentAuthor,
  align,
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
        aria-label="Add reaction"
        title="Add reaction"
        onClick={() => setOpen((v) => !v)}
        className="cursor-pointer opacity-50 transition-opacity hover:opacity-100"
        style={{ color: 'var(--text-tertiary)' }}
      >
        <SmilePlus size={12} strokeWidth={2} />
      </button>

      {open && (
        <div
          className={`liquid-glass-pill animate-row-in absolute bottom-full z-30 mb-1.5 flex items-center gap-0.5 rounded-full px-1.5 py-1 shadow-lg ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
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
                onClick={() => {
                  setOpen(false);
                  void onToggle(emoji);
                }}
                className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[15px] transition-transform hover:scale-125 active:scale-95"
                style={
                  active
                    ? { backgroundColor: 'rgba(16, 185, 129, 0.18)' }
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
