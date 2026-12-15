-- Add per-client Claude Project / Claude Code Web URL
ALTER TABLE workspaces ADD COLUMN claude_project_url TEXT;

UPDATE workspaces
SET claude_project_url = 'https://claude.ai/code/project/chan_01H1FYEC6PEkWeXnaYAEQu3w'
WHERE slug = 'gfuchselite';
