-- Expand items.status CHECK constraint to support 'on_hold' and 'future'
PRAGMA foreign_keys = OFF;

CREATE TABLE items_new (
  id TEXT PRIMARY KEY,
  workspace_slug TEXT NOT NULL REFERENCES workspaces(slug) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  raw_input TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('later', 'building', 'on_hold', 'future', 'done')) DEFAULT 'later',
  starred INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL CHECK (category IN ('bug', 'tweak', 'feature')) DEFAULT 'tweak',
  scope_status TEXT NOT NULL CHECK (scope_status IN ('included', 'needs_quote', 'approved')) DEFAULT 'included',
  quote_amount INTEGER,
  screenshot_url TEXT,
  screenshot_reactions_json TEXT,
  notes_text TEXT,
  notes_images_json TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

INSERT INTO items_new (
  id, workspace_slug, title, description, raw_input, status, starred, sort_order,
  category, scope_status, quote_amount, screenshot_url, screenshot_reactions_json,
  notes_text, notes_images_json, created_at, updated_at, completed_at
)
SELECT
  id, workspace_slug, title, description, raw_input, status, starred, sort_order,
  category, scope_status, quote_amount, screenshot_url, screenshot_reactions_json,
  notes_text, notes_images_json, created_at, updated_at, completed_at
FROM items;

DROP TABLE items;
ALTER TABLE items_new RENAME TO items;

CREATE INDEX IF NOT EXISTS idx_items_workspace_status
  ON items (workspace_slug, status, sort_order ASC, updated_at DESC);

PRAGMA foreign_keys = ON;
