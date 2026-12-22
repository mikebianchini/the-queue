CREATE TABLE IF NOT EXISTS email_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  resend_api_key TEXT,
  from_email TEXT,
  from_name TEXT,
  reply_to TEXT,
  timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
  auto_enabled INTEGER NOT NULL DEFAULT 1,
  notify_on_shipped INTEGER NOT NULL DEFAULT 1,
  notify_on_started INTEGER NOT NULL DEFAULT 1,
  notify_on_builder_note INTEGER NOT NULL DEFAULT 1,
  last_sent_at TEXT,
  last_error TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS workspace_email_settings (
  workspace_slug TEXT PRIMARY KEY REFERENCES workspaces(slug) ON DELETE CASCADE,
  emails_json TEXT NOT NULL DEFAULT '[]',
  auto_notify INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
