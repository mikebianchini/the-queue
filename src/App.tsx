import React, { useEffect, useState } from 'react';
import { AdminView } from './components/admin/AdminView';
import { ClientView } from './components/client/ClientView';
import { UpdateBanner } from './components/UpdateBanner';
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

  return (
    <>
      {route.mode === 'admin' ? (
        <AdminView theme={theme} onToggleTheme={toggleTheme} />
      ) : (
        <ClientView
          workspaceSlug={route.workspaceSlug}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      )}
      <UpdateBanner />
    </>
  );
};
