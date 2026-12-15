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
