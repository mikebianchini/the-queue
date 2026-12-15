-- Persistent agent dispatch queue for 24/7 Cloud (GitHub/@claude) & Local Mac (Antigravity/Claude CLI)
CREATE TABLE IF NOT EXISTS agent_dispatches (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  workspace_slug TEXT NOT NULL,
  agent TEXT NOT NULL CHECK (agent IN ('claude_cloud', 'claude_local', 'antigravity')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'dispatched', 'completed', 'failed')) DEFAULT 'pending',
  target_repo TEXT,
  target_path TEXT,
  prompt TEXT NOT NULL,
  external_url TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_agent_dispatches_status
  ON agent_dispatches (status, created_at ASC);
