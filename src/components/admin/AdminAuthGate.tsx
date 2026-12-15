import React, { useCallback, useEffect, useState } from 'react';
import { Delete, Lock } from 'lucide-react';
import { isBuilderUnlocked, navigateSpa, verifyBuilderPin } from '../../lib/adminAuth';
import { BrandLockup } from '../BrandLockup';

interface AdminAuthGateProps {
  children: React.ReactNode;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export const AdminAuthGate: React.FC<AdminAuthGateProps> = ({ children }) => {
  const [unlocked, setUnlocked] = useState<boolean>(isBuilderUnlocked);
  const [pin, setPin] = useState('');
  const [errorShake, setErrorShake] = useState(false);

  const submitPin = useCallback((candidate: string) => {
    if (verifyBuilderPin(candidate)) {
      navigator.vibrate?.(12);
      setUnlocked(true);
      setPin('');
    } else {
      navigator.vibrate?.([20, 40, 20]);
      setErrorShake(true);
      window.setTimeout(() => {
        setErrorShake(false);
        setPin('');
      }, 420);
    }
  }, []);

  const handleDigit = useCallback(
    (d: string) => {
      if (errorShake) return;
      if (d === 'del') {
        setPin((prev) => prev.slice(0, -1));
        return;
      }
      if (!/^\d$/.test(d)) return;
      setPin((prev) => {
        if (prev.length >= 4) return prev;
        const next = prev + d;
        if (next.length === 4) {
          window.setTimeout(() => submitPin(next), 90);
        }
        return next;
      });
    },
    [errorShake, submitPin],
  );

  useEffect(() => {
    if (unlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) {
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        handleDigit('del');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [unlocked, handleDigit]);

  if (unlocked) {
    return <>{children}</>;
  }

  return (
    <div className="liquid-canvas flex min-h-dvh flex-col items-center justify-center px-6 py-10">
      <div className="liquid-glass-card w-full max-w-[340px] rounded-[32px] px-7 py-8 text-center">
        <div className="mb-5 flex justify-center">
          <BrandLockup size="md" />
        </div>

        <div className="mb-1 flex items-center justify-center gap-1.5">
          <Lock size={13} strokeWidth={2.2} style={{ color: 'var(--text-tertiary)' }} />
          <span
            className="text-[12px] font-semibold uppercase tracking-[0.08em]"
            style={{ color: 'var(--text-tertiary)' }}
          >
            Builder Console
          </span>
        </div>

        <p className="text-[14px]" style={{ color: 'var(--text-secondary)' }}>
          Enter your 4-digit PIN
        </p>

        {/* 4 PIN Dots */}
        <div
          className={`my-6 flex items-center justify-center gap-4 ${
            errorShake ? 'animate-pin-shake' : ''
          }`}
        >
          {[0, 1, 2, 3].map((idx) => {
            const filled = pin.length > idx;
            return (
              <span
                key={idx}
                className="h-3.5 w-3.5 rounded-full transition-all duration-150"
                style={{
                  backgroundColor: errorShake
                    ? '#F43F5E'
                    : filled
                      ? 'var(--accent-ink)'
                      : 'transparent',
                  border: `1.5px solid ${
                    errorShake
                      ? '#F43F5E'
                      : filled
                        ? 'var(--accent-ink)'
                        : 'var(--text-tertiary)'
                  }`,
                  transform: filled ? 'scale(1.12)' : 'scale(1)',
                }}
              />
            );
          })}
        </div>

        {/* iOS Liquid Glass Keypad */}
        <div className="mx-auto grid max-w-[236px] grid-cols-3 gap-3.5">
          {DIGITS.map((item, idx) => {
            if (item === '') {
              return <div key={`empty-${idx}`} />;
            }
            if (item === 'del') {
              return (
                <button
                  key="del"
                  type="button"
                  aria-label="Backspace"
                  onClick={() => handleDigit('del')}
                  className="flex h-16 w-16 cursor-pointer items-center justify-center rounded-full transition-transform active:scale-90"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  <Delete size={20} strokeWidth={1.9} />
                </button>
              );
            }
            return (
              <button
                key={item}
                type="button"
                onClick={() => handleDigit(item)}
                className="liquid-glass-card flex h-16 w-16 cursor-pointer items-center justify-center rounded-full text-[22px] font-semibold tabular-nums active:scale-90"
                style={{ color: 'var(--text-primary)' }}
              >
                {item}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => navigateSpa('/?w=gfuchselite')}
          className="mt-6 cursor-pointer text-[12px] font-medium opacity-70 transition-opacity hover:opacity-100"
          style={{ color: 'var(--text-secondary)' }}
        >
          Back to Queue
        </button>
      </div>
    </div>
  );
};
