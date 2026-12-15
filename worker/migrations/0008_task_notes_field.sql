-- Add admin-editable task notes text and note images array to items
ALTER TABLE items ADD COLUMN notes_text TEXT;
ALTER TABLE items ADD COLUMN notes_images_json TEXT;
