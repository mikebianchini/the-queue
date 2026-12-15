-- Add per-client project binding fields for Claude Code & Antigravity
ALTER TABLE workspaces ADD COLUMN repo_path TEXT;
ALTER TABLE workspaces ADD COLUMN github_repo TEXT;

UPDATE workspaces
SET github_repo = 'mikebianchini/Gfuchselite'
WHERE slug = 'gfuchselite' AND github_repo IS NULL;
