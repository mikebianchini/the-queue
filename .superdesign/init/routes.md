# Application Routes

Router: Lightweight URL pathname/query router in `src/App.tsx`.

| Route | Component | Layout | Summary |
|---|---|---|---|
| `/` & `/?w=<workspaceSlug>` | `src/components/client/ClientView.tsx` | `ClientHeader` + `.duo-shell` (single-column mobile / 2-pane Duo split view) + `InputBar` | Client mobile & foldable PWA: Building Now hero card, draggable/swipeable Up Next list, weekly Done history, conversational task sheet/pane with image attachments. |
| `/admin` | `src/components/admin/AdminView.tsx` | `AdminAuthGate` + sticky Liquid Glass header + `max-w-3xl` body | Builder Admin Console: 3-metric summary strip, workspace filter, Manage Clients modal, search, Quick Add intake, grouped status sections, inline full-width conversation reply drawer, Copy Prompt, and 2-step delete. |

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
