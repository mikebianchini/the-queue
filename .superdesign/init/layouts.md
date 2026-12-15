# Shared Layout Components

## App Root Router
- File: `src/App.tsx`
- Description: Client-side route switch between Client Mobile/Duo PWA (`/`, `/?w=<slug>`) and Builder Admin Console (`/admin`).

```tsx
import React, { useEffect, useState } from 'react';
import { AdminView } from './components/admin/AdminView';
import { ClientView } from './components/client/ClientView';
import { useTheme } from './lib/useTheme';

function resolveRoute(): { mode: 'admin' | 'client'; workspaceSlug: string } {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash;
  if (path === '/admin' || path.endsWith('/admin') || hash === '#/admin') {
    return { mode: 'admin', workspaceSlug: 'gfuchselite' };
  }

  const params = new URLSearchParams(window.location.search);
  const workspaceSlug = (params.get('w') || 'gfuchselite').trim().toLowerCase();
  return { mode: 'client', workspaceSlug };
}

export const App: React.FC = () => {
  const [route, setRoute] = useState(resolveRoute);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    const sync = () => setRoute(resolveRoute());
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener('hashchange', sync);
    };
  }, []);

  if (route.mode === 'admin') {
    return <AdminView theme={theme} onToggleTheme={toggleTheme} />;
  }

  return (
    <ClientView
      workspaceSlug={route.workspaceSlug}
      theme={theme}
      onToggleTheme={toggleTheme}
    />
  );
};

```

## ClientHeader
- File: `src/components/client/ClientHeader.tsx`
- Description: Sticky translucent Liquid Glass co-branded header (`theQueue.` + client workspace name/logo) and sliding `Queue | Done` segmented pill toggle.

```tsx
import React from 'react';
import { CheckCircle2, Layers } from 'lucide-react';
import { BrandLockup } from '../BrandLockup';

export type ClientTab = 'queue' | 'done';

interface ClientHeaderProps {
  workspaceName: string;
  workspaceLogoUrl?: string | null;
  workspaceTitleFont?: string;
  activeTab: ClientTab;
  onTabChange: (tab: ClientTab) => void;
}

export const ClientHeader: React.FC<ClientHeaderProps> = ({
  workspaceName,
  workspaceLogoUrl,
  workspaceTitleFont,
  activeTab,
  onTabChange,
}) => {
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
          <BrandLockup size="md" />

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
                  boxShadow:
                    '0 3px 10px rgba(15, 23, 42, 0.2), 0 1px 2px rgba(15, 23, 42, 0.12)',
                }}
              />
            ) : (
              <span
                className="liquid-glass-card flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-[11px] font-bold"
                style={{ color: 'var(--text-primary)' }}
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

```

## InputBar
- File: `src/components/client/InputBar.tsx`
- Description: iMessage-style floating frosted Liquid Glass bottom intake pill with camera screenshot upload and send button.

```tsx
import React, { useRef, useState } from 'react';
import { ArrowUp, Camera, Loader2, X } from 'lucide-react';

interface InputBarProps {
  onSubmit: (rawInput: string, screenshotUrl: string | null) => Promise<void>;
  isSubmitting: boolean;
}

export const InputBar: React.FC<InputBarProps> = ({ onSubmit, isSubmitting }) => {
  const [text, setText] = useState('');
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const canSend = text.trim().length > 0 && !isSubmitting;

  const adjustHeight = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setScreenshotUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canSend) return;
    const payloadText = text.trim();
    const payloadImage = screenshotUrl;
    setText('');
    setScreenshotUrl(null);
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
    await onSubmit(payloadText, payloadImage);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 pt-6 md:sticky md:inset-x-auto"
      style={{
        paddingBottom: 'max(env(safe-area-inset-bottom), 16px)',
        backgroundImage: 'var(--glass-fade-bottom)',
      }}
    >
      <div className="mx-auto max-w-md px-4">
        {/* Optional screenshot thumbnail preview */}
        {screenshotUrl && (
          <div className="liquid-glass-pill pointer-events-auto mb-2.5 inline-flex items-center gap-2 rounded-2xl p-1.5">
            <img
              src={screenshotUrl}
              alt="Screenshot preview"
              className="h-12 w-12 rounded-xl object-cover"
            />
            <button
              type="button"
              aria-label="Remove screenshot"
              onClick={() => setScreenshotUrl(null)}
              className="mr-1 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full"
              style={{
                backgroundColor: 'var(--glass-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <X size={13} strokeWidth={2.4} />
            </button>
          </div>
        )}

        {/* Floating Apple Liquid Glass Pill */}
        <form
          onSubmit={handleSubmit}
          className="liquid-glass-pill pointer-events-auto flex items-end gap-2 rounded-[28px] px-2.5 py-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />

          <button
            type="button"
            aria-label="Attach screenshot"
            onClick={() => fileInputRef.current?.click()}
            disabled={isSubmitting}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all hover:opacity-80 active:scale-90 disabled:opacity-40"
            style={{ color: 'var(--text-secondary)' }}
          >
            <Camera size={20} strokeWidth={1.8} />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              adjustHeight();
            }}
            onKeyDown={handleKeyDown}
            placeholder="Add to The Queue..."
            disabled={isSubmitting}
            className="max-h-28 min-h-[36px] flex-1 resize-none bg-transparent py-[7px] text-[15px] leading-[1.35] outline-none placeholder:opacity-55"
            style={{ color: 'var(--text-primary)' }}
          />

          <button
            type="submit"
            aria-label="Send to The Queue"
            disabled={!canSend}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all duration-150 active:scale-90 disabled:cursor-default disabled:opacity-25"
            style={{
              backgroundColor: 'var(--accent-ink)',
              color: 'var(--accent-ink-fg)',
            }}
          >
            {isSubmitting ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <ArrowUp size={18} strokeWidth={2.4} />
            )}
          </button>
        </form>
      </div>
    </div>
  );
};

```
