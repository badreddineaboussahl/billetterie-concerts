ALTER TABLE concerts ADD COLUMN IF NOT EXISTS supprime_le timestamp with time zone;

CREATE TABLE IF NOT EXISTS remboursements (
    billet_id bigint PRIMARY KEY REFERENCES billets (id),
    demande_le timestamp with time zone NOT NULL DEFAULT CURRENT_TIMESTAMP,
    accepte_le timestamp with time zone,
    accepte_par bigint REFERENCES utilisateurs (id),
    CONSTRAINT remboursements_acceptation_complete
        CHECK ((accepte_le IS NULL) = (accepte_par IS NULL))
);

ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS prenom_demande text;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS nom_demande text;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS email_demande text;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS motif text;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS confirmation_achat boolean;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS conditions_lues boolean;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS eligible boolean;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS montant_demande numeric(12,2);
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS commentaire text;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS consentement boolean;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS refuse_le timestamp with time zone;
ALTER TABLE remboursements ADD COLUMN IF NOT EXISTS refuse_par bigint REFERENCES utilisateurs(id);
