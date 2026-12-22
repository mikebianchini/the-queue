import {
  fetchPushPublicKey,
  subscribePushApi,
  unsubscribePushApi,
  type PushStatusResponse,
} from './api';

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    nav.standalone === true
  );
}

export function isPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'Browser';
  const ua = navigator.userAgent || '';
  const standalone = isStandalonePwa();
  if (/iPhone/.test(ua)) return standalone ? 'iPhone (PWA)' : 'iPhone';
  if (/iPad/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
    return standalone ? 'iPad (PWA)' : 'iPad';
  }
  if (/Android/.test(ua)) return standalone ? 'Android (PWA)' : 'Android';
  if (/Macintosh|Mac OS X/.test(ua)) {
    return /Safari/.test(ua) && !/Chrome/.test(ua) ? 'Mac (Safari)' : 'Mac';
  }
  if (/Windows/.test(ua)) return 'Windows';
  return 'Browser';
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const normalized = base64String.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = window.atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    output[i] = binary.charCodeAt(i);
  }
  return output;
}

function keysEqual(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.byteLength) return false;
  const viewA = new Uint8Array(a);
  for (let i = 0; i < viewA.length; i++) {
    if (viewA[i] !== b[i]) return false;
  }
  return true;
}

export async function getCurrentPushSubscription(): Promise<PushSubscription | null> {
  if (!isPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function enablePushNotifications(params: {
  prefetchedPublicKey?: string | null;
  notifyNewTasks: boolean;
  notifyClientComments: boolean;
}): Promise<{
  status: PushStatusResponse;
  subscription: PushSubscription;
}> {
  if (!isPushSupported()) {
    throw new Error('Push notifications are not supported in this browser.');
  }

  // CRITICAL (iOS Safari): requestPermission must execute directly from the user gesture
  // BEFORE any awaited network request or Service Worker lookup.
  const permission =
    Notification.permission === 'granted'
      ? 'granted'
      : await Notification.requestPermission();

  if (permission === 'denied') {
    throw new Error('PERMISSION_DENIED');
  }
  if (permission !== 'granted') {
    throw new Error('Notification permission was dismissed. Tap Enable again to allow alerts.');
  }

  // Ensure the Service Worker is registered at root scope
  let reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) {
    reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }
  const readyReg = await navigator.serviceWorker.ready;
  const activeReg = readyReg || reg;

  let publicKey = params.prefetchedPublicKey?.trim() || null;
  if (!publicKey) {
    const keyRes = await fetchPushPublicKey();
    if (keyRes.localDev) {
      throw new Error('Push notifications only send from the deployed HTTPS app.');
    }
    publicKey = keyRes.publicKey;
  }
  if (!publicKey) {
    throw new Error('Server push key is unavailable. Try again in a moment.');
  }

  const appServerKey = urlBase64ToUint8Array(publicKey);
  let subscription = await activeReg.pushManager.getSubscription();

  // If an existing subscription uses a different VAPID public key, re-subscribe cleanly.
  if (subscription) {
    const existingKey = subscription.options?.applicationServerKey ?? null;
    if (!keysEqual(existingKey, appServerKey)) {
      await subscription.unsubscribe().catch(() => false);
      subscription = null;
    }
  }

  if (!subscription) {
    subscription = await activeReg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: appServerKey,
    });
  }

  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('Browser did not return valid push subscription keys.');
  }

  const status = await subscribePushApi({
    endpoint: json.endpoint,
    keys: {
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    },
    deviceLabel: detectDeviceLabel(),
    notifyNewTasks: params.notifyNewTasks,
    notifyClientComments: params.notifyClientComments,
  });

  return { status, subscription };
}

export async function updatePushPreferences(params: {
  notifyNewTasks: boolean;
  notifyClientComments: boolean;
}): Promise<PushStatusResponse> {
  const subscription = await getCurrentPushSubscription();
  if (!subscription) {
    throw new Error('No active notification subscription on this device.');
  }
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
    throw new Error('Subscription keys are missing. Please re-enable notifications.');
  }
  return subscribePushApi({
    endpoint: json.endpoint,
    keys: {
      p256dh: json.keys.p256dh,
      auth: json.keys.auth,
    },
    deviceLabel: detectDeviceLabel(),
    notifyNewTasks: params.notifyNewTasks,
    notifyClientComments: params.notifyClientComments,
  });
}

export async function disablePushNotifications(): Promise<PushStatusResponse | null> {
  const subscription = await getCurrentPushSubscription();
  if (!subscription) return null;
  const endpoint = subscription.endpoint;
  await subscription.unsubscribe().catch(() => false);
  return unsubscribePushApi(endpoint);
}

export function clearAppBadgeSafely(): void {
  if (typeof navigator === 'undefined') return;
  const nav = navigator as Navigator & { clearAppBadge?: () => Promise<void> };
  if (typeof nav.clearAppBadge === 'function') {
    nav.clearAppBadge().catch(() => undefined);
  }
}
