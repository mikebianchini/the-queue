-- Add reactions_json column to task_notes for Tapback-style emoji reactions
ALTER TABLE task_notes ADD COLUMN reactions_json TEXT;
