CREATE TABLE IF NOT EXISTS achats (
    id uuid PRIMARY KEY,
    client_id bigint NOT NULL REFERENCES utilisateurs(id)
);

ALTER TABLE reservations ADD COLUMN IF NOT EXISTS achat_id uuid REFERENCES achats(id);
CREATE INDEX IF NOT EXISTS reservations_achat_idx ON reservations (achat_id);