import { useCallback, useEffect, useState } from 'react';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

async function fetchDeployedVersion(): Promise<string | null> {
  try {
    const res = await fetch(`./version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { version?: unknown };
    return typeof data.version === 'string' ? data.version : null;
  } catch {
    return null;
  }
}

/**
 * Detects when a newer build has been deployed than the one currently running.
 * Checks on launch, whenever the app comes back to the foreground (the common
 * case for an iPhone Home Screen PWA, which resumes instead of reloading), and
 * every few minutes while visible.
 */
export function useAppUpdate() {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD) return;

    let cancelled = false;
    const check = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      const deployed = await fetchDeployedVersion();
      if (!cancelled && deployed && deployed !== __APP_VERSION__) {
        setUpdateAvailable(true);
      }
    };

    void check();
    const interval = window.setInterval(check, CHECK_INTERVAL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    window.addEventListener('pageshow', onVisible);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      window.removeEventListener('pageshow', onVisible);
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    setUpdating(true);
    try {
      // Pick up any new service worker too, then reload to load the fresh build.
      const reg = await navigator.serviceWorker?.getRegistration();
      await reg?.update();
    } catch {
      // A failed service worker check should never block the reload.
    }
    window.location.reload();
  }, []);

  return { updateAvailable, updating, applyUpdate };
}
