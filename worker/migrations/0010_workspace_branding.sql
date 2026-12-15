-- Add website_url, accent_color, and google_font_url to workspaces for auto-pulled client branding
ALTER TABLE workspaces ADD COLUMN website_url TEXT;
ALTER TABLE workspaces ADD COLUMN accent_color TEXT;
ALTER TABLE workspaces ADD COLUMN google_font_url TEXT;
