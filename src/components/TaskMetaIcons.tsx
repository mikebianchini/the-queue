import {
  Bug,
  CheckCircle2,
  Clock,
  ListTodo,
  PauseCircle,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { ItemCategory, ItemStatus } from '../types/queue';

export function StatusIcon({
  status,
  size = 13,
  className = '',
}: {
  status: ItemStatus;
  size?: number;
  className?: string;
}) {
  switch (status) {
    case 'building':
      return <Zap size={size} strokeWidth={2.2} className={className} />;
    case 'later':
      return <ListTodo size={size} strokeWidth={2.2} className={className} />;
    case 'on_hold':
      return <PauseCircle size={size} strokeWidth={2.2} className={className} />;
    case 'future':
      return <Clock size={size} strokeWidth={2.2} className={className} />;
    case 'done':
      return <CheckCircle2 size={size} strokeWidth={2.2} className={className} />;
  }
}

export function CategoryIcon({
  category,
  size = 12,
  className = '',
}: {
  category: ItemCategory;
  size?: number;
  className?: string;
}) {
  switch (category) {
    case 'bug':
      return <Bug size={size} strokeWidth={2.2} className={className} />;
    case 'tweak':
      return <SlidersHorizontal size={size} strokeWidth={2.2} className={className} />;
    case 'feature':
      return <Sparkles size={size} strokeWidth={2.2} className={className} />;
  }
}

export const CATEGORY_META: Record<
  ItemCategory,
  { label: string; textClass: string; pillClass: string }
> = {
  bug: {
    label: 'Bug',
    textClass: 'text-rose-500',
    pillClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400',
  },
  tweak: {
    label: 'Tweak',
    textClass: 'text-sky-500',
    pillClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-400',
  },
  feature: {
    label: 'Feature',
    textClass: 'text-violet-500',
    pillClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-400',
  },
};
