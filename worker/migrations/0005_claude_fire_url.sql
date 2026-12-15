-- Per-client Claude scheduled task Fire URL (API trigger) for "Send to Claude project".
-- The bearer token is NOT stored here: it lives in a Worker secret named
-- CLAUDE_FIRE_TOKEN_<SLUG> (slug upper-cased, non-alphanumerics as "_").
ALTER TABLE workspaces ADD COLUMN claude_fire_url TEXT;

-- Allow the new 'claude_project' dispatch agent (SQLite can't alter a CHECK, so rebuild the table).
CREATE TABLE agent_dispatches_new (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  workspace_slug TEXT NOT NULL,
  agent TEXT NOT NULL CHECK (agent IN ('claude_cloud', 'claude_local', 'antigravity', 'claude_project')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'dispatched', 'completed', 'failed')) DEFAULT 'pending',
  target_repo TEXT,
  target_path TEXT,
  prompt TEXT NOT NULL,
  external_url TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO agent_dispatches_new SELECT
  id, item_id, workspace_slug, agent, status, target_repo, target_path, prompt, external_url, error, created_at, updated_at
FROM agent_dispatches;

DROP TABLE agent_dispatches;
ALTER TABLE agent_dispatches_new RENAME TO agent_dispatches;

CREATE INDEX IF NOT EXISTS idx_agent_dispatches_status
  ON agent_dispatches (status, created_at ASC);
