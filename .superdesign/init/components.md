# Shared UI Components

Framework: React 19 + Vite 6 + TypeScript + Tailwind CSS v4 + Lucide React.

## BrandMark
- File: `src/components/BrandMark.tsx`
- Description: Active Stack 3-pill squircle SVG brand icon.
- Key props: `size?: number`, `className?: string`

```tsx
import React from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/** The Active Stack — 3-pill stack brand icon with subtle machined glass rim */
export const BrandMark: React.FC<BrandMarkProps> = ({ size = 32, className }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 512 512"
    width={size}
    height={size}
    className={className}
    aria-hidden="true"
  >
    <defs>
      <linearGradient id="tq-bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#232329" />
        <stop offset="100%" stopColor="#0D0D10" />
      </linearGradient>
      <linearGradient id="tq-emerald" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#34D399" />
        <stop offset="100%" stopColor="#10B981" />
      </linearGradient>
    </defs>
    <rect width="512" height="512" rx="120" fill="url(#tq-bg)" />
    <rect
      x="6"
      y="6"
      width="500"
      height="500"
      rx="114"
      fill="none"
      stroke="rgba(255,255,255,0.16)"
      strokeWidth="10"
    />
    <rect x="116" y="144" width="280" height="56" rx="28" fill="url(#tq-emerald)" />
    <rect x="116" y="228" width="280" height="56" rx="28" fill="#FFFFFF" />
    <rect x="116" y="312" width="280" height="56" rx="28" fill="#64748B" />
  </svg>
);

```

## BrandLockup
- File: `src/components/BrandLockup.tsx`
- Description: Co-branded `theQueue.` lockup with BrandMark, dual-weight Plus Jakarta Sans wordmark, and emerald dot.
- Key props: `size?: "md" | "lg"`

```tsx
import React from 'react';
import { BrandMark } from './BrandMark';

interface BrandLockupProps {
  size?: 'md' | 'lg';
}

/**
 * Branded lockup for The Queue:
 * Machined Active Stack squircle + bespoke Plus Jakarta Sans dual-weight wordmark
 * with the signature emerald accent period matching the top active pill.
 */
export const BrandLockup: React.FC<BrandLockupProps> = ({ size = 'lg' }) => {
  const iconSize = size === 'lg' ? 32 : 28;
  const wordSize = size === 'lg' ? 'text-[24px]' : 'text-[21px]';

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <div
        className="shrink-0 overflow-hidden rounded-[10px]"
        style={{
          boxShadow:
            '0 4px 12px rgba(15, 23, 42, 0.22), 0 1px 2px rgba(15, 23, 42, 0.14)',
        }}
      >
        <BrandMark size={iconSize} />
      </div>

      <h1
        className={`flex items-baseline leading-none select-none ${wordSize}`}
        style={{
          fontFamily:
            '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Inter", sans-serif',
        }}
      >
        <span
          className="font-medium tracking-[-0.02em]"
          style={{ color: 'var(--text-secondary)' }}
        >
          the
        </span>
        <span
          className="ml-[3px] font-extrabold tracking-[-0.045em]"
          style={{ color: 'var(--text-primary)' }}
        >
          Queue
        </span>
        <span
          aria-hidden="true"
          className="ml-[2px] inline-block h-[6px] w-[6px] rounded-full"
          style={{
            backgroundColor: '#10B981',
            boxShadow: '0 0 8px rgba(16, 185, 129, 0.55)',
          }}
        />
      </h1>
    </div>
  );
};

```

## ItemIconBadge
- File: `src/lib/itemIcon.tsx`
- Description: Semantic Lucide icon inside a subtle tinted glass tile mapped from task title/category.
- Key props: `item`, `size?: "sm" | "md"`

```tsx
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
  const box = size === 'md' ? 'h-8 w-8 rounded-[10px]' : 'h-7 w-7 rounded-[9px]';
  const iconPx = size === 'md' ? 15 : 14;

  return (
    <span
      className={`flex shrink-0 items-center justify-center ${box}`}
      style={{ backgroundColor: bg, color }}
      aria-hidden="true"
    >
      <Icon size={iconPx} strokeWidth={2} />
    </span>
  );
};

```

## Toast
- File: `src/components/client/Toast.tsx`
- Description: Floating frosted Liquid Glass status pill above the bottom input bar.
- Key props: `message: string | null`

```tsx
import React from 'react';

interface ToastProps {
  message: string | null;
}

export const Toast: React.FC<ToastProps> = ({ message }) => {
  if (!message) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="liquid-glass-pill animate-toast pointer-events-none fixed left-1/2 z-40 max-w-[90vw] whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold tracking-[-0.01em]"
      style={{
        bottom: 'calc(max(env(safe-area-inset-bottom), 16px) + 76px)',
        color: 'var(--text-primary)',
      }}
    >
      {message}
    </div>
  );
};

```
