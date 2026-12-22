-- Web Push VAPID configuration (auto-generated on first use if env secrets are unset)
CREATE TABLE IF NOT EXISTS push_config (
  id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  private_jwk TEXT NOT NULL,
  subject TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Registered browser / PWA push subscriptions for builder alerts
CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  device_label TEXT,
  notify_new_tasks INTEGER NOT NULL DEFAULT 1,
  notify_client_comments INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
