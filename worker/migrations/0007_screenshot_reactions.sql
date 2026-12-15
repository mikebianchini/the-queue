-- Add screenshot_reactions_json column to items for Tapback-style reactions on task screenshots
ALTER TABLE items ADD COLUMN screenshot_reactions_json TEXT;
