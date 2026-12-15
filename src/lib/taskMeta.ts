import type { ItemCategory, ItemStatus } from '../types/queue';

/**
 * Auto-detects whether a task is a Bug, Tweak, or Feature from its title/description.
 */
export function detectTaskCategory(text: string): ItemCategory {
  const lower = (text || '').toLowerCase();
  if (!lower.trim()) return 'feature';
  if (
    /\b(fix|bug|broken|error|crash|glitch|can't|cannot|doesn't|not working|issue|missing|blank|wrong|overlap|broken)\b/.test(
      lower,
    )
  ) {
    return 'bug';
  }
  if (
    /\b(change|update|tweak|rename|format|adjust|move|remove|hide|font|color|size|text|copy|label|spacing|align|sort|order|clean up|declutter)\b/.test(
      lower,
    )
  ) {
    return 'tweak';
  }
  return 'feature';
}

export interface StatusMeta {
  value: ItemStatus;
  label: string;
  sectionLabel: string;
  textClass: string;
  pillClass: string;
  dotColor: string;
}

export const STATUS_META: Record<ItemStatus, StatusMeta> = {
  building: {
    value: 'building',
    label: 'Building',
    sectionLabel: 'Building Now',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    pillClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
    dotColor: '#10B981',
  },
  later: {
    value: 'later',
    label: 'Up Next',
    sectionLabel: 'Up Next',
    textClass: 'text-slate-600 dark:text-slate-300',
    pillClass: 'bg-slate-500/12 text-slate-600 dark:text-slate-300',
    dotColor: '#64748B',
  },
  on_hold: {
    value: 'on_hold',
    label: 'On Hold',
    sectionLabel: 'On Hold',
    textClass: 'text-amber-600 dark:text-amber-400',
    pillClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400',
    dotColor: '#F59E0B',
  },
  future: {
    value: 'future',
    label: 'Future',
    sectionLabel: 'Future',
    textClass: 'text-indigo-600 dark:text-indigo-400',
    pillClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400',
    dotColor: '#6366F1',
  },
  done: {
    value: 'done',
    label: 'Done',
    sectionLabel: 'Shipped',
    textClass: 'text-emerald-600 dark:text-emerald-400',
    pillClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400',
    dotColor: '#10B981',
  },
};

export const ALL_STATUS_ORDER: ItemStatus[] = [
  'building',
  'later',
  'on_hold',
  'future',
  'done',
];

export const COMPOSER_STATUS_ORDER: ItemStatus[] = [
  'later',
  'building',
  'on_hold',
  'future',
];
