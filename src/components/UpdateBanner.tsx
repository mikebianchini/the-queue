import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useAppUpdate } from '../lib/useAppUpdate';

export const UpdateBanner: React.FC = () => {
  const { updateAvailable, updating, applyUpdate } = useAppUpdate();
  if (!updateAvailable) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="liquid-glass-pill animate-toast fixed left-1/2 z-50 flex max-w-[92vw] items-center gap-3 whitespace-nowrap rounded-full py-1.5 pl-4 pr-1.5 text-[13px] font-semibold tracking-[-0.01em]"
      style={{
        bottom: 'calc(max(env(safe-area-inset-bottom), 16px) + 76px)',
        color: 'var(--text-primary)',
      }}
    >
      <span>New version available</span>
      <button
        type="button"
        onClick={applyUpdate}
        disabled={updating}
        className="flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-opacity active:opacity-70 disabled:opacity-60"
        style={{ background: 'var(--accent-ink)', color: 'var(--accent-ink-fg)' }}
      >
        <RefreshCw size={14} strokeWidth={2.4} className={updating ? 'animate-spin' : undefined} />
        {updating ? 'Updating…' : 'Update'}
      </button>
    </div>
  );
};
