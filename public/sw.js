const CACHE_NAME = 'the-queue-v3';
const APP_SHELL = ['./', './index.html', './manifest.json', './icons/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => undefined),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
    ),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const reqUrl = new URL(request.url);
  if (
    request.method !== 'GET' ||
    reqUrl.pathname.startsWith('/api/') ||
    reqUrl.pathname === '/version.json' ||
    reqUrl.pathname === '/sw.js' ||
    reqUrl.pathname === '/manifest.json'
  ) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match('./'))),
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch {
      const text = event.data.text();
      data = { body: text };
    }
  }

  const title =
    typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'The Queue';
  const body =
    typeof data.body === 'string' && data.body.trim()
      ? data.body.trim()
      : 'New customer activity in The Queue';
  const url = typeof data.url === 'string' && data.url.trim() ? data.url.trim() : '/admin';
  const tag =
    typeof data.tag === 'string' && data.tag.trim() ? data.tag.trim() : 'the-queue-alert';

  const tasks = [
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      tag,
      data: {
        url,
        itemId: data.itemId || null,
        workspaceSlug: data.workspaceSlug || null,
      },
    }),
  ];

  if (typeof self.navigator?.setAppBadge === 'function') {
    const badgeCount = typeof data.badge === 'number' && data.badge > 0 ? data.badge : 1;
    try {
      const maybePromise = self.navigator.setAppBadge(badgeCount);
      if (maybePromise && typeof maybePromise.catch === 'function') {
        tasks.push(maybePromise.catch(() => undefined));
      }
    } catch {
      // Ignore badge API errors on unsupported platforms
    }
  }

  event.waitUntil(Promise.all(tasks));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawData = event.notification.data || {};
  const targetPath =
    typeof rawData.url === 'string' && rawData.url.startsWith('/') ? rawData.url : '/admin';
  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      const sameOrigin = windowClients.filter((client) => {
        try {
          return new URL(client.url).origin === self.location.origin;
        } catch {
          return false;
        }
      });

      const adminClient = sameOrigin.find((client) => {
        try {
          return new URL(client.url).pathname.startsWith('/admin');
        } catch {
          return false;
        }
      });

      const chosen = adminClient || sameOrigin[0];
      if (chosen) {
        chosen.postMessage({
          type: 'PUSH_OPEN_TASK',
          url: targetPath,
          itemId: rawData.itemId || null,
          workspaceSlug: rawData.workspaceSlug || null,
        });
        if (!adminClient && typeof chosen.navigate === 'function') {
          return chosen.navigate(targetUrl).then((navigated) => (navigated || chosen).focus());
        }
        return chosen.focus();
      }

      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});

function urlBase64ToUint8Array(base64String) {
  const normalized = base64String.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const output = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    output[i] = binary.charCodeAt(i);
  }
  return output;
}

self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(
    (async () => {
      const keyRes = await fetch('/api/push/public-key');
      if (!keyRes.ok) return;
      const keyData = await keyRes.json();
      if (!keyData || typeof keyData.publicKey !== 'string' || !keyData.publicKey) return;

      const subscription = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
      });
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys || !json.keys.p256dh || !json.keys.auth) return;

      await fetch('/api/push/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: json.keys,
        }),
      });
    })().catch(() => undefined),
  );
});
