import React, { useRef } from 'react';
import { CheckCircle2, Layers } from 'lucide-react';
import { navigateSpa } from '../../lib/adminAuth';
import { BrandLockup } from '../BrandLockup';

export type ClientTab = 'queue' | 'done';

interface ClientHeaderProps {
  workspaceName: string;
  workspaceLogoUrl?: string | null;
  workspaceTitleFont?: string;
  workspaceAccentColor?: string;
  activeTab: ClientTab;
  onTabChange: (tab: ClientTab) => void;
}

export const ClientHeader: React.FC<ClientHeaderProps> = ({
  workspaceName,
  workspaceLogoUrl,
  workspaceTitleFont,
  workspaceAccentColor,
  activeTab,
  onTabChange,
}) => {
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  // Hidden 3-tap gesture on theQueue. logo to jump straight to /admin
  const handleLogoTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= 3) {
      tapCountRef.current = 0;
      navigateSpa('/admin');
      return;
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 650);
  };

  return (
    <header
      className="liquid-glass-header sticky top-0 z-20"
      style={{
        paddingTop: 'max(env(safe-area-inset-top), 12px)',
        borderBottom: '1px solid var(--border-hairline)',
      }}
    >
      <div className="mx-auto max-w-md px-5 pb-3 pt-1.5">
        {/* Single-row symmetrical co-branded header */}
        <div className="mb-3 flex items-center justify-between gap-3">
          <div onClick={handleLogoTap} className="cursor-default">
            <BrandLockup size="md" />
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <span
              className="truncate text-[15px]"
              style={{
                color: 'var(--text-primary)',
                fontWeight: 800,
                fontStyle: 'italic',
                letterSpacing: '-0.03em',
                fontFamily: workspaceTitleFont
                  ? `"${workspaceTitleFont}", -apple-system, BlinkMacSystemFont, sans-serif`
                  : undefined,
              }}
            >
              {workspaceName}
            </span>
            {workspaceLogoUrl ? (
              <img
                src={workspaceLogoUrl}
                alt={`${workspaceName} logo`}
                className="h-7 w-7 shrink-0 rounded-[8px] object-cover"
                style={{
                  boxShadow: workspaceAccentColor
                    ? `0 0 0 1.5px ${workspaceAccentColor}55, 0 3px 10px rgba(15, 23, 42, 0.2)`
                    : '0 3px 10px rgba(15, 23, 42, 0.2), 0 1px 2px rgba(15, 23, 42, 0.12)',
                }}
              />
            ) : (
              <span
                className="liquid-glass-card flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[11px] font-bold"
                style={
                  workspaceAccentColor
                    ? {
                        backgroundColor: `${workspaceAccentColor}20`,
                        color: workspaceAccentColor,
                        border: `1px solid ${workspaceAccentColor}45`,
                      }
                    : { color: 'var(--text-primary)' }
                }
              >
                {workspaceName.slice(0, 2).toUpperCase()}
              </span>
            )}
          </div>
        </div>

        {/* Liquid Glass Segmented Pill Toggle */}
        <div
          role="tablist"
          aria-label="Queue view"
          className="liquid-glass-well relative grid grid-cols-2 rounded-full p-[3px]"
        >
          <span
            aria-hidden="true"
            className="liquid-glass-thumb pointer-events-none absolute bottom-[3px] top-[3px] w-[calc(50%-3px)] rounded-full transition-transform duration-300"
            style={{
              transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)',
              transform: activeTab === 'queue' ? 'translateX(3px)' : 'translateX(calc(100% + 3px))',
            }}
          />
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'queue'}
            onClick={() => onTabChange('queue')}
            className="relative z-10 inline-flex cursor-pointer items-center justify-center gap-1.5 py-[6px] text-[13px] font-semibold tracking-[-0.01em] transition-colors"
            style={{
              color: activeTab === 'queue' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <Layers size={14} strokeWidth={2} />
            <span>Queue</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'done'}
            onClick={() => onTabChange('done')}
            className="relative z-10 inline-flex cursor-pointer items-center justify-center gap-1.5 py-[6px] text-[13px] font-semibold tracking-[-0.01em] transition-colors"
            style={{
              color: activeTab === 'done' ? 'var(--text-primary)' : 'var(--text-secondary)',
            }}
          >
            <CheckCircle2 size={14} strokeWidth={2} />
            <span>Done</span>
          </button>
        </div>
      </div>
    </header>
  );
};
