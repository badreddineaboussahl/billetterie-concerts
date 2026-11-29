CREATE TABLE IF NOT EXISTS notifications_lues (
    utilisateur_id bigint NOT NULL REFERENCES utilisateurs(id) ON DELETE CASCADE,
    cle text NOT NULL,
    PRIMARY KEY (utilisateur_id, cle)
);
