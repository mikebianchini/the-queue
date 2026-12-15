import React from 'react';
import { CalendarCheck2, Check } from 'lucide-react';
import type { QueueItem } from '../../types/queue';

interface DoneListProps {
  items: QueueItem[];
  onOpen: (item: QueueItem) => void;
}

interface WeekGroup {
  key: string;
  label: string;
  items: QueueItem[];
}

function getStartOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day;
  d.setDate(diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function formatWeekLabel(weekStart: Date): string {
  const nowStart = getStartOfWeek(new Date());
  const diffDays = Math.round(
    (nowStart.getTime() - weekStart.getTime()) / (1000 * 60 * 60 * 24),
  );
  if (diffDays <= 0) return 'This Week';
  if (diffDays <= 7) return 'Last Week';
  return `Week of ${weekStart.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })}`;
}

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
}

export const DoneList: React.FC<DoneListProps> = ({ items, onOpen }) => {
  if (items.length === 0) {
    return (
      <div className="py-20 text-center">
        <p className="text-[15px]" style={{ color: 'var(--text-tertiary)' }}>
          Shipped updates will appear here.
        </p>
      </div>
    );
  }

  const sorted = [...items].sort((a, b) => {
    const tA = new Date(a.completedAt ?? a.updatedAt).getTime();
    const tB = new Date(b.completedAt ?? b.updatedAt).getTime();
    return tB - tA;
  });

  const groupsMap = new Map<string, WeekGroup>();
  for (const item of sorted) {
    const dt = new Date(item.completedAt ?? item.updatedAt);
    const weekStart = getStartOfWeek(dt);
    const key = weekStart.toISOString();
    const existing = groupsMap.get(key);
    if (existing) {
      existing.items.push(item);
    } else {
      groupsMap.set(key, {
        key,
        label: formatWeekLabel(weekStart),
        items: [item],
      });
    }
  }

  const groups = Array.from(groupsMap.values());

  return (
    <div className="space-y-7">
      {groups.map((group) => (
        <section key={group.key} className="space-y-2.5">
          <div className="flex items-center justify-between px-1.5">
            <div className="flex items-center gap-1.5">
              <CalendarCheck2 size={12} strokeWidth={2.2} style={{ color: 'var(--text-tertiary)' }} />
              <h2
                className="text-[11px] font-semibold uppercase tracking-[0.07em]"
                style={{ color: 'var(--text-tertiary)' }}
              >
                {group.label}
              </h2>
            </div>
            <span
              className="text-[11px] font-medium tabular-nums opacity-75"
              style={{ color: 'var(--text-tertiary)' }}
            >
              {group.items.length}
            </span>
          </div>

          <div className="liquid-glass-group rounded-[22px]">
            {group.items.map((item, idx) => (
              <div key={item.id}>
                {idx > 0 && (
                  <div
                    className="mx-4 h-px"
                    style={{ backgroundColor: 'var(--glass-divider)' }}
                  />
                )}
                <button
                  type="button"
                  onClick={() => onOpen(item)}
                  className="liquid-glass-row animate-row-in flex min-h-[56px] w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left active:scale-[0.992]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full"
                      style={{
                        backgroundColor: 'rgba(16, 185, 129, 0.14)',
                        color: '#10B981',
                      }}
                    >
                      <Check size={12} strokeWidth={2.75} />
                    </span>
                    <span
                      className="truncate text-[15px] font-medium tracking-[-0.014em]"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {item.title}
                    </span>
                  </div>
                  <span
                    className="shrink-0 text-[12px] font-medium tabular-nums"
                    style={{ color: 'var(--text-tertiary)' }}
                  >
                    {formatShortDate(item.completedAt ?? item.updatedAt)}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};
