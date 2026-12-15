-- Allow storing per-client Fire Token and MCP Key in D1 (never returned in public workspace payloads)
ALTER TABLE workspaces ADD COLUMN claude_fire_token TEXT;
ALTER TABLE workspaces ADD COLUMN mcp_key TEXT;
