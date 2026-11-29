CREATE TABLE IF NOT EXISTS artistes (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nom text NOT NULL,
    nom_cle text NOT NULL UNIQUE,
    discipline text,
    photo_contenu bytea,
    photo_type text
);

ALTER TABLE concerts ADD COLUMN IF NOT EXISTS artiste_id bigint REFERENCES artistes(id);
ALTER TABLE concerts ADD COLUMN IF NOT EXISTS genre text;

BEGIN;
ALTER TABLE concerts DROP CONSTRAINT IF EXISTS concerts_genre_check;
UPDATE concerts SET genre = 'chaabi' WHERE genre = 'andalouse';
ALTER TABLE concerts ADD CONSTRAINT concerts_genre_check
    CHECK (genre IN ('rap-hip-hop', 'chaabi', 'gnawa', 'electro-dj'));
COMMIT;

INSERT INTO artistes (nom, nom_cle)
SELECT MIN(TRIM(artiste)), LOWER(TRIM(artiste))
FROM concerts
WHERE artiste_id IS NULL AND TRIM(artiste) <> ''
GROUP BY LOWER(TRIM(artiste))
ON CONFLICT DO NOTHING;

UPDATE concerts
SET artiste_id = (SELECT a.id FROM artistes a WHERE a.nom_cle = LOWER(TRIM(concerts.artiste)))
WHERE artiste_id IS NULL AND TRIM(artiste) <> '';

CREATE INDEX IF NOT EXISTS concerts_artiste_idx ON concerts(artiste_id);
