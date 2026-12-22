/**
 * Zero-dependency Web Push implementation for Cloudflare Workers using Web Crypto.
 * - RFC 8292: VAPID authentication (ES256 JWT)
 * - RFC 8291 / RFC 8188: Message encryption (aes128gcm)
 */

export interface PushEnv {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string;
  VAPID_SUBJECT?: string;
}

export interface VapidConfig {
  publicKey: string;
  privateJwk: string;
  subject: string;
}

export interface PushSubscriptionInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  deviceLabel?: string | null;
  notifyNewTasks?: boolean;
  notifyClientComments?: boolean;
}

export interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  device_label: string | null;
  notify_new_tasks: number;
  notify_client_comments: number;
  created_at: string;
  updated_at: string;
}

export interface PushStatus {
  subscribed: boolean;
  subscriptionCount: number;
  notifyNewTasks: boolean;
  notifyClientComments: boolean;
}

export interface PushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  itemId?: string;
  workspaceSlug?: string;
  badge?: number;
}

export type PushEventType = 'new_task' | 'client_comment' | 'test';

export interface NotifyResult {
  sent: number;
  failed: number;
  pruned: number;
  errors: string[];
}

const DEFAULT_VAPID_SUBJECT = 'https://the-queue.mikebianchini.workers.dev';
const textEncoder = new TextEncoder();

let tablesReady = false;

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlDecode(str: string): Uint8Array {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function concatBytes(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, arr) => sum + arr.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

function utf8(str: string): Uint8Array {
  return textEncoder.encode(str);
}

function uint32be(value: number): Uint8Array {
  const buf = new Uint8Array(4);
  new DataView(buf.buffer).setUint32(0, value, false);
  return buf;
}

function truncateText(text: string, maxLength: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxLength) return trimmed;
  return `${trimmed.slice(0, maxLength - 1).trimEnd()}…`;
}

export function isAllowedPushEndpoint(raw: string): boolean {
  if (!raw || typeof raw !== 'string' || raw.length > 2048) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;

  const host = parsed.hostname.toLowerCase();
  return (
    host === 'web.push.apple.com' ||
    host.endsWith('.push.apple.com') ||
    host === 'fcm.googleapis.com' ||
    host === 'android.googleapis.com' ||
    host === 'push.services.mozilla.com' ||
    host.endsWith('.push.services.mozilla.com') ||
    host.endsWith('.notify.windows.com') ||
    host.endsWith('.push.samsungosp.com')
  );
}

export function validatePushSubscriptionInput(body: unknown):
  | { ok: true; value: PushSubscriptionInput }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Invalid subscription payload' };
  }
  const raw = body as {
    endpoint?: unknown;
    keys?: { p256dh?: unknown; auth?: unknown };
    deviceLabel?: unknown;
    notifyNewTasks?: unknown;
    notifyClientComments?: unknown;
  };

  const endpoint = typeof raw.endpoint === 'string' ? raw.endpoint.trim() : '';
  if (!isAllowedPushEndpoint(endpoint)) {
    return { ok: false, error: 'Unsupported or invalid push endpoint URL' };
  }

  const p256dh = typeof raw.keys?.p256dh === 'string' ? raw.keys.p256dh.trim() : '';
  const auth = typeof raw.keys?.auth === 'string' ? raw.keys.auth.trim() : '';
  if (!p256dh || !auth) {
    return { ok: false, error: 'Missing push subscription encryption keys' };
  }

  let p256dhBytes: Uint8Array;
  let authBytes: Uint8Array;
  try {
    p256dhBytes = base64UrlDecode(p256dh);
    authBytes = base64UrlDecode(auth);
  } catch {
    return { ok: false, error: 'Push subscription keys are not valid base64url' };
  }

  if (p256dhBytes.length !== 65 || p256dhBytes[0] !== 0x04) {
    return { ok: false, error: 'Invalid p256dh public key format' };
  }
  if (authBytes.length !== 16) {
    return { ok: false, error: 'Invalid auth secret length' };
  }

  const deviceLabel =
    typeof raw.deviceLabel === 'string' && raw.deviceLabel.trim()
      ? raw.deviceLabel.trim().slice(0, 80)
      : null;

  return {
    ok: true,
    value: {
      endpoint,
      p256dh,
      auth,
      deviceLabel,
      notifyNewTasks:
        typeof raw.notifyNewTasks === 'boolean' ? raw.notifyNewTasks : undefined,
      notifyClientComments:
        typeof raw.notifyClientComments === 'boolean'
          ? raw.notifyClientComments
          : undefined,
    },
  };
}

export async function ensurePushTables(db: D1Database): Promise<void> {
  if (tablesReady) return;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS push_config (
          id TEXT PRIMARY KEY,
          public_key TEXT NOT NULL,
          private_jwk TEXT NOT NULL,
          subject TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
      )
      .run();
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS push_subscriptions (
          endpoint TEXT PRIMARY KEY,
          p256dh TEXT NOT NULL,
          auth TEXT NOT NULL,
          device_label TEXT,
          notify_new_tasks INTEGER NOT NULL DEFAULT 1,
          notify_client_comments INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
      )
      .run();
    tablesReady = true;
  } catch (err) {
    tablesReady = false;
    throw err;
  }
}

export async function getOrCreateVapidConfig(
  db: D1Database,
  env: PushEnv = {},
): Promise<VapidConfig> {
  const envPublic = env.VAPID_PUBLIC_KEY?.trim();
  const envPrivate = env.VAPID_PRIVATE_JWK?.trim();
  const subject = env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT;

  if (envPublic && envPrivate) {
    return {
      publicKey: envPublic,
      privateJwk: envPrivate,
      subject,
    };
  }

  await ensurePushTables(db);

  const existing = await db
    .prepare('SELECT public_key, private_jwk, subject FROM push_config WHERE id = ?')
    .bind('vapid')
    .first<{ public_key: string; private_jwk: string; subject: string }>();

  if (existing?.public_key && existing?.private_jwk) {
    return {
      publicKey: existing.public_key,
      privateJwk: existing.private_jwk,
      subject: env.VAPID_SUBJECT?.trim() || existing.subject || DEFAULT_VAPID_SUBJECT,
    };
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const rawPublic = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const privateJwkObj = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const publicKey = base64UrlEncode(rawPublic);
  const privateJwk = JSON.stringify(privateJwkObj);

  await db
    .prepare(
      'INSERT OR IGNORE INTO push_config (id, public_key, private_jwk, subject) VALUES (?, ?, ?, ?)',
    )
    .bind('vapid', publicKey, privateJwk, subject)
    .run();

  const stored = await db
    .prepare('SELECT public_key, private_jwk, subject FROM push_config WHERE id = ?')
    .bind('vapid')
    .first<{ public_key: string; private_jwk: string; subject: string }>();

  if (stored?.public_key && stored?.private_jwk) {
    return {
      publicKey: stored.public_key,
      privateJwk: stored.private_jwk,
      subject: env.VAPID_SUBJECT?.trim() || stored.subject || DEFAULT_VAPID_SUBJECT,
    };
  }

  return { publicKey, privateJwk, subject };
}

export async function getPushStatus(
  db: D1Database,
  endpoint?: string | null,
): Promise<PushStatus> {
  await ensurePushTables(db);
  const countRow = await db
    .prepare('SELECT COUNT(*) as count FROM push_subscriptions')
    .first<{ count: number }>();
  const subscriptionCount = Number(countRow?.count ?? 0);

  if (!endpoint?.trim()) {
    return {
      subscribed: false,
      subscriptionCount,
      notifyNewTasks: true,
      notifyClientComments: true,
    };
  }

  const subRow = await db
    .prepare(
      'SELECT notify_new_tasks, notify_client_comments FROM push_subscriptions WHERE endpoint = ?',
    )
    .bind(endpoint.trim())
    .first<{ notify_new_tasks: number; notify_client_comments: number }>();

  if (!subRow) {
    return {
      subscribed: false,
      subscriptionCount,
      notifyNewTasks: true,
      notifyClientComments: true,
    };
  }

  return {
    subscribed: true,
    subscriptionCount,
    notifyNewTasks: Boolean(subRow.notify_new_tasks),
    notifyClientComments: Boolean(subRow.notify_client_comments),
  };
}

export async function upsertPushSubscription(
  db: D1Database,
  input: PushSubscriptionInput,
): Promise<PushStatus> {
  await ensurePushTables(db);

  const existing = await db
    .prepare(
      'SELECT device_label, notify_new_tasks, notify_client_comments FROM push_subscriptions WHERE endpoint = ?',
    )
    .bind(input.endpoint)
    .first<{
      device_label: string | null;
      notify_new_tasks: number;
      notify_client_comments: number;
    }>();

  const notifyNewTasks =
    input.notifyNewTasks !== undefined
      ? input.notifyNewTasks
        ? 1
        : 0
      : (existing?.notify_new_tasks ?? 1);
  const notifyClientComments =
    input.notifyClientComments !== undefined
      ? input.notifyClientComments
        ? 1
        : 0
      : (existing?.notify_client_comments ?? 1);
  const deviceLabel = input.deviceLabel ?? existing?.device_label ?? null;
  const now = new Date().toISOString();

  await db
    .prepare(
      `INSERT INTO push_subscriptions
        (endpoint, p256dh, auth, device_label, notify_new_tasks, notify_client_comments, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(endpoint) DO UPDATE SET
         p256dh = excluded.p256dh,
         auth = excluded.auth,
         device_label = excluded.device_label,
         notify_new_tasks = excluded.notify_new_tasks,
         notify_client_comments = excluded.notify_client_comments,
         updated_at = excluded.updated_at`,
    )
    .bind(
      input.endpoint,
      input.p256dh,
      input.auth,
      deviceLabel,
      notifyNewTasks,
      notifyClientComments,
      now,
      now,
    )
    .run();

  return getPushStatus(db, input.endpoint);
}

export async function deletePushSubscription(
  db: D1Database,
  endpoint: string,
): Promise<PushStatus> {
  await ensurePushTables(db);
  await db
    .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
    .bind(endpoint.trim())
    .run();
  return getPushStatus(db);
}

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, toArrayBuffer(data));
  return new Uint8Array(sig);
}

export async function createVapidAuthHeader(
  endpoint: string,
  vapid: VapidConfig,
): Promise<string> {
  const aud = new URL(endpoint).origin;
  const exp = Math.floor(Date.now() / 1000) + 43200; // 12 hours

  const headerB64 = base64UrlEncode(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = base64UrlEncode(
    utf8(JSON.stringify({ aud, exp, sub: vapid.subject })),
  );
  const unsigned = `${headerB64}.${payloadB64}`;

  const privateKey = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(vapid.privateJwk) as JsonWebKey,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );

  // Web Crypto ECDSA returns IEEE P1363 raw 64-byte (r || s), matching ES256 JWS directly.
  const signature = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    toArrayBuffer(utf8(unsigned)),
  );
  const jwt = `${unsigned}.${base64UrlEncode(new Uint8Array(signature))}`;
  return `vapid t=${jwt}, k=${vapid.publicKey}`;
}

export async function encryptWebPushPayload(
  plaintextJson: string,
  uaPublicBase64Url: string,
  authBase64Url: string,
): Promise<Uint8Array> {
  const uaPublicBytes = base64UrlDecode(uaPublicBase64Url);
  const authSecret = base64UrlDecode(authBase64Url);

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(uaPublicBytes),
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );

  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const asPublicBytes = new Uint8Array(
    await crypto.subtle.exportKey('raw', asKeyPair.publicKey),
  );
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      asKeyPair.privateKey,
      256,
    ),
  );

  const salt = crypto.getRandomValues(new Uint8Array(16));

  // RFC 8291 Section 3.4 key derivation
  const prkKey = await hmacSha256(authSecret, ecdhSecret);
  const keyInfo = concatBytes(utf8('WebPush: info\0'), uaPublicBytes, asPublicBytes);
  const ikm = await hmacSha256(prkKey, concatBytes(keyInfo, new Uint8Array([0x01])));

  // RFC 8188 Section 2.2 / 2.3 content encryption key and nonce
  const prk = await hmacSha256(salt, ikm);
  const cekInfo = concatBytes(utf8('Content-Encoding: aes128gcm\0'), new Uint8Array([0x01]));
  const cek = (await hmacSha256(prk, cekInfo)).slice(0, 16);
  const nonceInfo = concatBytes(utf8('Content-Encoding: nonce\0'), new Uint8Array([0x01]));
  const nonce = (await hmacSha256(prk, nonceInfo)).slice(0, 12);

  // Single-record payload with RFC 8188 final-record delimiter 0x02
  const record = concatBytes(utf8(plaintextJson), new Uint8Array([0x02]));
  const aesKey = await crypto.subtle.importKey(
    'raw',
    toArrayBuffer(cek),
    { name: 'AES-GCM' },
    false,
    ['encrypt'],
  );
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(nonce), tagLength: 128 },
      aesKey,
      toArrayBuffer(record),
    ),
  );

  // 86-byte aes128gcm header: salt (16) || rs (4) || idlen (1) || keyid (65)
  const header = concatBytes(
    salt,
    uint32be(4096),
    new Uint8Array([asPublicBytes.length]),
    asPublicBytes,
  );
  return concatBytes(header, ciphertext);
}

export async function sendPushToSubscription(
  sub: Pick<PushSubscriptionRow, 'endpoint' | 'p256dh' | 'auth'>,
  payload: PushNotificationPayload,
  vapid: VapidConfig,
): Promise<{ ok: boolean; status: number; gone: boolean; error?: string }> {
  const safePayload: PushNotificationPayload = {
    ...payload,
    title: truncateText(payload.title, 80),
    body: truncateText(payload.body, 180),
  };

  const encryptedBody = await encryptWebPushPayload(
    JSON.stringify(safePayload),
    sub.p256dh,
    sub.auth,
  );
  const authHeader = await createVapidAuthHeader(sub.endpoint, vapid);

  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body: toArrayBuffer(encryptedBody),
  });

  if (res.ok) {
    return { ok: true, status: res.status, gone: false };
  }

  const gone = res.status === 404 || res.status === 410;
  const errBody = await res.text().catch(() => '');
  return {
    ok: false,
    status: res.status,
    gone,
    error: `HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`,
  };
}

export async function notifyBuilders(
  db: D1Database,
  env: PushEnv,
  eventType: PushEventType,
  payload: PushNotificationPayload,
  targetEndpoint?: string | null,
): Promise<NotifyResult> {
  await ensurePushTables(db);

  let rows: PushSubscriptionRow[] = [];
  if (eventType === 'new_task') {
    const res = await db
      .prepare('SELECT * FROM push_subscriptions WHERE notify_new_tasks = 1')
      .all<PushSubscriptionRow>();
    rows = res.results ?? [];
  } else if (eventType === 'client_comment') {
    const res = await db
      .prepare('SELECT * FROM push_subscriptions WHERE notify_client_comments = 1')
      .all<PushSubscriptionRow>();
    rows = res.results ?? [];
  } else if (targetEndpoint?.trim()) {
    const row = await db
      .prepare('SELECT * FROM push_subscriptions WHERE endpoint = ?')
      .bind(targetEndpoint.trim())
      .first<PushSubscriptionRow>();
    rows = row ? [row] : [];
  } else {
    const res = await db
      .prepare('SELECT * FROM push_subscriptions')
      .all<PushSubscriptionRow>();
    rows = res.results ?? [];
  }

  if (rows.length === 0) {
    return { sent: 0, failed: 0, pruned: 0, errors: [] };
  }

  const vapid = await getOrCreateVapidConfig(db, env);
  const outcomes = await Promise.allSettled(
    rows.map((sub) => sendPushToSubscription(sub, payload, vapid)),
  );

  let sent = 0;
  let failed = 0;
  let pruned = 0;
  const errors: string[] = [];

  for (let i = 0; i < outcomes.length; i++) {
    const sub = rows[i];
    const outcome = outcomes[i];
    if (outcome.status === 'fulfilled') {
      if (outcome.value.ok) {
        sent += 1;
      } else {
        failed += 1;
        if (outcome.value.error) errors.push(outcome.value.error);
        if (outcome.value.gone) {
          await db
            .prepare('DELETE FROM push_subscriptions WHERE endpoint = ?')
            .bind(sub.endpoint)
            .run()
            .catch(() => undefined);
          pruned += 1;
        }
      }
    } else {
      failed += 1;
      errors.push(
        outcome.reason instanceof Error
          ? outcome.reason.message
          : 'Push request failed',
      );
    }
  }

  return { sent, failed, pruned, errors };
}
