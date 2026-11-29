ALTER TABLE IF EXISTS concerts
    ADD COLUMN IF NOT EXISTS adresse text,
    ADD COLUMN IF NOT EXISTS latitude numeric(9,6),
    ADD COLUMN IF NOT EXISTS longitude numeric(9,6);

CREATE TABLE IF NOT EXISTS zones_concert (
    concert_id bigint NOT NULL REFERENCES concerts(id) ON DELETE CASCADE,
    position integer NOT NULL,
    nom varchar(80) NOT NULL,
    prix numeric(12,2) NOT NULL CHECK (prix >= 0),
    PRIMARY KEY (concert_id, position)
);

ALTER TABLE zones_concert
    ADD COLUMN IF NOT EXISTS capacite integer CHECK (capacite >= 0);
