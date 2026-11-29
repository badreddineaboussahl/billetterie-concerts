CREATE TABLE IF NOT EXISTS favoris_concert (
    utilisateur_id bigint NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
    concert_id bigint NOT NULL REFERENCES concerts(id) ON DELETE CASCADE,
    PRIMARY KEY (utilisateur_id, concert_id)
);
