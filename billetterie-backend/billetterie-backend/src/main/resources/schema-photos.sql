ALTER TABLE IF EXISTS concerts
    ADD COLUMN IF NOT EXISTS photo_contenu bytea,
    ADD COLUMN IF NOT EXISTS photo_type text;
