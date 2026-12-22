import React from 'react';
import {
  Check,
  Clock,
  Mail,
  PauseCircle,
  Play,
  Plus,
  Send,
  Sparkles,
  ListTodo,
} from 'lucide-react';
import {
  buildTaskTimeline,
  formatDateTime,
  getTimelineDurationBadge,
  type TimelineEntry,
  type TimelineTone,
} from '../lib/dateTime';
import type { QueueItem } from '../types/queue';

interface TaskTimelineProps {
  item: QueueItem;
  audience: 'admin' | 'client';
}

const TONE_DOT_CLASSES: Record<TimelineTone, string> = {
  emerald: 'bg-emerald-500/16 text-emerald-600 dark:text-emerald-400',
  amber: 'bg-amber-500/16 text-amber-600 dark:text-amber-400',
  indigo: 'bg-indigo-500/16 text-indigo-600 dark:text-indigo-400',
  sky: 'bg-sky-500/16 text-sky-600 dark:text-sky-400',
  slate: 'bg-slate-500/14 text-slate-600 dark:text-slate-300',
};

function renderEntryIcon(entry: TimelineEntry) {
  switch (entry.kind) {
    case 'shipped':
      return <Check size={10} strokeWidth={2.75} />;
    case 'started':
      return <Play size={9} strokeWidth={2.4} className="translate-x-[0.5px]" />;
    case 'paused':
      return <PauseCircle size={10} strokeWidth={2.3} />;
    case 'future':
      return <Sparkles size={10} strokeWidth={2.2} />;
    case 'dispatched':
      return <Send size={9} strokeWidth={2.3} />;
    case 'emailed':
      return <Mail size={9.5} strokeWidth={2.3} />;
    case 'queued':
      return <ListTodo size={10} strokeWidth={2.2} />;
    case 'created':
    default:
      return <Plus size={10} strokeWidth={2.5} />;
  }
}

export const TaskTimeline: React.FC<TaskTimelineProps> = ({ item, audience }) => {
  const entries = buildTaskTimeline(item, audience);
  if (entries.length === 0) return null;

  const durationBadge = getTimelineDurationBadge(item);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Clock size={12} strokeWidth={2.2} style={{ color: 'var(--text-tertiary)' }} />
          <span
            className="text-[10.5px] font-semibold uppercase tracking-[0.06em]"
            style={{ color: 'var(--text-tertiary)' }}
          >
            Timeline
          </span>
        </div>

        {durationBadge && (
          <span className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {durationBadge}
          </span>
        )}
      </div>

      <ol className="relative space-y-0">
        {entries.map((entry, idx) => {
          const isLast = idx === entries.length - 1;
          return (
            <li key={entry.id} className="relative flex items-start gap-2.5 pb-2.5 last:pb-0">
              {/* Hairline vertical connector rail */}
              {!isLast && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-[9.5px] top-[20px] w-px"
                  style={{ backgroundColor: 'var(--glass-divider)' }}
                />
              )}

              <span
                className={`relative z-10 mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${TONE_DOT_CLASSES[entry.tone]}`}
              >
                {renderEntryIcon(entry)}
              </span>

              <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 pt-0.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <span
                    className="text-[12.5px] font-medium leading-snug"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {entry.label}
                  </span>
                  {entry.detail && (
                    <span
                      className="rounded-full px-1.5 py-[1px] text-[10px] font-medium"
                      style={{
                        backgroundColor: 'var(--glass-surface-strong)',
                        border: '1px solid var(--border-hairline)',
                        color: 'var(--text-secondary)',
                      }}
                    >
                      {entry.detail}
                    </span>
                  )}
                </div>

                <span
                  className="shrink-0 text-[11.5px] font-medium tabular-nums"
                  style={{ color: 'var(--text-tertiary)' }}
                >
                  {formatDateTime(entry.createdAt)}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
