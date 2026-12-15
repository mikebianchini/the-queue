-- D1 schema for The Queue (multi-tenant PWA + Builder Console + MCP)
CREATE TABLE IF NOT EXISTS workspaces (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  subtitle TEXT,
  logo_url TEXT,
  title_font TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS items (
  id TEXT PRIMARY KEY,
  workspace_slug TEXT NOT NULL REFERENCES workspaces(slug) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  raw_input TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('later', 'building', 'done')) DEFAULT 'later',
  starred INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL CHECK (category IN ('bug', 'tweak', 'feature')) DEFAULT 'tweak',
  scope_status TEXT NOT NULL CHECK (scope_status IN ('included', 'needs_quote', 'approved')) DEFAULT 'included',
  quote_amount INTEGER,
  screenshot_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_items_workspace_status
  ON items (workspace_slug, status, sort_order ASC, updated_at DESC);

CREATE TABLE IF NOT EXISTS task_notes (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  author TEXT NOT NULL CHECK (author IN ('client', 'builder')),
  author_name TEXT NOT NULL,
  body TEXT NOT NULL,
  image_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_task_notes_item
  ON task_notes (item_id, created_at ASC);

INSERT OR IGNORE INTO workspaces (slug, name, subtitle, logo_url, title_font)
VALUES
  ('gfuchselite', 'GF Elite', 'Baseball & Softball Training App', './logos/gfuchselite.svg', 'Allo'),
  ('summitdental', 'Summit Dental', 'Patient Intake Portal', NULL, NULL);
