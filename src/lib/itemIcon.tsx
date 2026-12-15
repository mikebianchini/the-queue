import React from 'react';
import {
  Bell,
  Bug,
  Calendar,
  FileDown,
  Globe,
  MessageSquare,
  Moon,
  Phone,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  UserRound,
} from 'lucide-react';
import type { QueueItem } from '../types/queue';

interface ItemIconConfig {
  Icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
  bg: string;
  color: string;
}

/**
 * Picks a clean, semantic Lucide icon + quiet Apple-style tinted backdrop
 * from the item's title/category so lists scan at a glance.
 */
export function getItemIcon(item: Pick<QueueItem, 'title' | 'category'>): ItemIconConfig {
  const t = item.title.toLowerCase();

  if (/\b(sms|text|reminder|notif|alert)\b/.test(t) && !/\bcan't see text\b/.test(t)) {
    return { Icon: Bell, bg: 'rgba(245, 158, 11, 0.14)', color: '#D97706' };
  }
  if (/\b(schedule|calendar|today|week|lesson)\b/.test(t)) {
    return { Icon: Calendar, bg: 'rgba(16, 185, 129, 0.14)', color: '#10B981' };
  }
  if (/\b(phone|call|number|dash)\b/.test(t)) {
    return { Icon: Phone, bg: 'rgba(14, 165, 233, 0.14)', color: '#0284C7' };
  }
  if (/\b(profile|player|school|parent|roster|user)\b/.test(t)) {
    return { Icon: UserRound, bg: 'rgba(99, 102, 241, 0.14)', color: '#6366F1' };
  }
  if (/\b(export|csv|download)\b/.test(t)) {
    return { Icon: FileDown, bg: 'rgba(14, 165, 233, 0.14)', color: '#0284C7' };
  }
  if (/\b(dark mode|contrast|theme)\b/.test(t)) {
    return { Icon: Moon, bg: 'rgba(100, 116, 139, 0.16)', color: '#64748B' };
  }
  if (/\b(spanish|language|translate)\b/.test(t)) {
    return { Icon: Globe, bg: 'rgba(139, 92, 246, 0.14)', color: '#7C3AED' };
  }
  if (/\b(insurance|login|auth|password|security)\b/.test(t)) {
    return { Icon: ShieldCheck, bg: 'rgba(16, 185, 129, 0.14)', color: '#10B981' };
  }
  if (item.category === 'bug') {
    return { Icon: Bug, bg: 'rgba(244, 63, 94, 0.14)', color: '#E11D48' };
  }
  if (item.category === 'feature') {
    return { Icon: Sparkles, bg: 'rgba(139, 92, 246, 0.14)', color: '#7C3AED' };
  }
  if (/\b(message|chat|note)\b/.test(t)) {
    return { Icon: MessageSquare, bg: 'rgba(14, 165, 233, 0.14)', color: '#0284C7' };
  }
  return { Icon: SlidersHorizontal, bg: 'rgba(100, 116, 139, 0.14)', color: '#64748B' };
}

export const ItemIconBadge: React.FC<{
  item: Pick<QueueItem, 'title' | 'category'>;
  size?: 'sm' | 'md';
}> = ({ item, size = 'sm' }) => {
  const { Icon, bg, color } = getItemIcon(item);
  const box = size === 'md' ? 'h-10 w-10 rounded-[13px]' : 'h-9 w-9 rounded-[12px]';
  const iconPx = size === 'md' ? 18 : 16;

  return (
    <span
      className={`flex shrink-0 items-center justify-center ${box}`}
      style={{
        backgroundColor: bg,
        color,
        boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.35)',
      }}
      aria-hidden="true"
    >
      <Icon size={iconPx} strokeWidth={2} />
    </span>
  );
};
