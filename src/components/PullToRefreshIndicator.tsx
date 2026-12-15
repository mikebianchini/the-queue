import React from 'react';
import { ArrowDown, Loader2 } from 'lucide-react';
import type { PullToRefreshState } from '../lib/usePullToRefresh';

/**
 * Liquid Glass pill revealed under the sticky header as the list is pulled down.
 * Its height grows with the pull, which pushes the list down like a native iOS refresh.
 */
export const PullToRefreshIndicator: React.FC<{ state: PullToRefreshState }> = ({ state }) => {
  const { distance, isPulling, isRefreshing, isArmed } = state;
  const visible = distance > 2 || isRefreshing;
  const progress = Math.min(1, distance / 64);

  return (
    <div
      aria-live="polite"
      className="flex items-center justify-center overflow-hidden"
      style={{
        height: `${Math.round(distance)}px`,
        transition: isPulling ? 'none' : 'height 260ms cubic-bezier(0.32, 0.72, 0, 1)',
      }}
    >
      {visible && (
        <div
          className="liquid-glass-card inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold"
          style={{
            color: 'var(--text-secondary)',
            opacity: isRefreshing ? 1 : 0.35 + progress * 0.65,
            transform: `scale(${isRefreshing ? 1 : 0.85 + progress * 0.15})`,
          }}
        >
          {isRefreshing ? (
            <Loader2 size={12} className="animate-spin" />
          ) : (
            <ArrowDown
              size={12}
              strokeWidth={2.4}
              style={{
                transform: `rotate(${isArmed ? 180 : 0}deg)`,
                transition: 'transform 180ms ease',
              }}
            />
          )}
          <span>{isRefreshing ? 'Updating…' : isArmed ? 'Release to refresh' : 'Pull to refresh'}</span>
        </div>
      )}
    </div>
  );
};
