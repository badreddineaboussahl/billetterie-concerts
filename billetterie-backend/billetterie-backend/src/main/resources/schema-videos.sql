CREATE TABLE IF NOT EXISTS bannieres_videos (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    titre text NOT NULL,
    contenu bytea,
    ressource text UNIQUE,
    supprime_le timestamptz,
    CHECK (contenu IS NOT NULL OR ressource IS NOT NULL)
);

INSERT INTO bannieres_videos (titre, ressource)
VALUES ('Stormy & Tif — Live à Genève', 'videos/stormy-tif-live.mp4')
ON CONFLICT (ressource) DO NOTHING;
