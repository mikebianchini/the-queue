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
      className="liquid-glass-pill animate-toast pointer-events-none fixed left-1/2 z-[70] max-w-[90vw] whitespace-nowrap rounded-full px-4 py-2 text-[13px] font-semibold tracking-[-0.01em]"
      style={{
        bottom: 'calc(max(env(safe-area-inset-bottom), 16px) + 76px)',
        color: 'var(--text-primary)',
      }}
    >
      {message}
    </div>
  );
};
