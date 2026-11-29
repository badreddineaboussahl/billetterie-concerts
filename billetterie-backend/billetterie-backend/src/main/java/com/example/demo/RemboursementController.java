package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class RemboursementController {
    private final JdbcTemplate jdbc;

    RemboursementController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional
    @PostMapping("/achats/billets/{reference}/annuler")
    public Map<String, String> annuler(@PathVariable UUID reference, @RequestBody Formulaire formulaire,
                                      HttpServletRequest requete) {
        long client = AchatController.exigerClient(requete);
        var billet = jdbc.query("""
                SELECT b.id, r.id, r.concert_id, b.prix
                FROM billets b JOIN reservations r ON r.id = b.reservation_id
                WHERE b.numero_billet = ? AND r.client_id = ? AND r.achat_id IS NOT NULL
                  AND r.statut IN ('CONFIRMEE', 'ANNULEE')
                """, (rs, index) -> new Billet(rs.getLong(1), rs.getLong(2), rs.getLong(3), rs.getBigDecimal(4)),
                reference.toString(), client).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));

        // Achats, modifications et annulations se coordonnent sur la ligne du concert.
        boolean avantConcert = Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT date_concert > CURRENT_TIMESTAMP FROM concerts WHERE id = ? FOR UPDATE",
                Boolean.class, billet.concert()));
        var demandeExistante = jdbc.queryForList("""
                SELECT CASE WHEN accepte_le IS NOT NULL THEN 'ACCEPTE'
                            WHEN refuse_le IS NOT NULL THEN 'REFUSE' ELSE 'EN_ATTENTE' END
                FROM remboursements WHERE billet_id = ?
                """, String.class, billet.id());
        if (!demandeExistante.isEmpty()) {
            return Map.of("statut", "ANNULE", "remboursement", demandeExistante.getFirst());
        }

        verifier(formulaire, billet.prix());
        if (!avantConcert || jdbc.update(
                "UPDATE billets SET statut = 'ANNULE' WHERE id = ? AND statut = 'EMIS'", billet.id()) == 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Ce billet ne peut plus être annulé.");
        }
        jdbc.update("UPDATE concerts SET stock_disponible = stock_disponible + 1 WHERE id = ?", billet.concert());
        jdbc.update("""
                INSERT INTO remboursements (billet_id, prenom_demande, nom_demande, email_demande, motif,
                    confirmation_achat, conditions_lues, eligible, montant_demande, commentaire, consentement)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, billet.id(), formulaire.prenom().strip(), formulaire.nom().strip(), formulaire.email().strip(),
                formulaire.motif().strip(), formulaire.confirmationAchat(), formulaire.conditionsLues(),
                formulaire.eligible(), formulaire.montant(), formulaire.commentaire() == null ? null : formulaire.commentaire().strip(),
                formulaire.consentement());
        jdbc.update("""
                UPDATE reservations SET statut = 'ANNULEE'
                WHERE id = ? AND statut = 'CONFIRMEE'
                  AND NOT EXISTS (SELECT 1 FROM billets WHERE reservation_id = ? AND statut = 'EMIS')
                """, billet.reservation(), billet.reservation());
        return Map.of("statut", "ANNULE", "remboursement", "EN_ATTENTE");
    }

    @GetMapping("/admin/remboursements")
    public ResponseEntity<List<Map<String, Object>>> lister(HttpServletRequest requete) {
        AdminConcertController.exigerAdministrateur(requete);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(jdbc.queryForList("""
                SELECT rb.billet_id AS id, rb.demande_le, r.date_creation AS achat_le, c.titre, b.categorie AS zone,
                       COALESCE(rb.montant_demande, b.prix) AS montant, b.numero_billet AS reference,
                       COALESCE(rb.prenom_demande, u.prenom) AS prenom, COALESCE(rb.nom_demande, u.nom) AS nom,
                       COALESCE(rb.email_demande, u.email) AS email, rb.motif, rb.commentaire,
                       rb.confirmation_achat, rb.conditions_lues, rb.eligible, rb.consentement,
                       CASE WHEN rb.accepte_le IS NOT NULL THEN 'ACCEPTE'
                            WHEN rb.refuse_le IS NOT NULL THEN 'REFUSE' ELSE 'EN_ATTENTE' END AS statut
                FROM remboursements rb JOIN billets b ON b.id = rb.billet_id
                JOIN reservations r ON r.id = b.reservation_id
                JOIN concerts c ON c.id = r.concert_id JOIN utilisateurs u ON u.id = r.client_id
                ORDER BY (rb.accepte_le IS NOT NULL OR rb.refuse_le IS NOT NULL), rb.demande_le DESC, rb.billet_id
                """));
    }

    @PostMapping("/admin/remboursements/{id}/accepter")
    public Map<String, String> accepter(@PathVariable long id, HttpServletRequest requete) {
        return decider(id, requete, true);
    }

    @PostMapping("/admin/remboursements/{id}/refuser")
    public Map<String, String> refuser(@PathVariable long id, HttpServletRequest requete) {
        return decider(id, requete, false);
    }

    private Map<String, String> decider(long id, HttpServletRequest requete, boolean accepter) {
        long admin = AdminConcertController.exigerAdministrateur(requete);
        String decision = accepter ? "ACCEPTE" : "REFUSE";
        String sql = accepter ? """
                UPDATE remboursements
                SET accepte_le = CURRENT_TIMESTAMP, accepte_par = ?
                """ : """
                UPDATE remboursements
                SET refuse_le = CURRENT_TIMESTAMP, refuse_par = ?
                """;
        int modifies = jdbc.update(sql + " WHERE billet_id = ? AND accepte_le IS NULL AND refuse_le IS NULL", admin, id);
        if (modifies == 0) {
            String statut = jdbc.queryForList("""
                    SELECT CASE WHEN accepte_le IS NOT NULL THEN 'ACCEPTE'
                                WHEN refuse_le IS NOT NULL THEN 'REFUSE' ELSE 'EN_ATTENTE' END
                    FROM remboursements WHERE billet_id = ?
                    """, String.class, id).stream().findFirst()
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
            if (!decision.equals(statut)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Cette demande a déjà été traitée.");
            }
        }
        return Map.of("statut", decision);
    }

    private static void verifier(Formulaire f, BigDecimal prix) {
        if (f == null || !renseigne(f.prenom(), 100) || !renseigne(f.nom(), 100)
                || !renseigne(f.email(), 254) || !f.email().strip().matches("[^\\s@]+@[^\\s@.]+(?:\\.[^\\s@.]+)+")
                || !renseigne(f.motif(), 500) || f.confirmationAchat() == null || f.conditionsLues() == null
                || f.eligible() == null || !Boolean.TRUE.equals(f.consentement())
                || f.montant() == null || f.montant().signum() < 0 || f.montant().scale() > 2
                || f.montant().compareTo(prix) > 0 || (prix.signum() > 0 && f.montant().signum() == 0)
                || (f.commentaire() != null && f.commentaire().length() > 2000)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vérifie le formulaire et le montant demandé.");
        }
    }

    private static boolean renseigne(String valeur, int longueur) {
        return valeur != null && !valeur.isBlank() && valeur.strip().length() <= longueur;
    }

    record Formulaire(String prenom, String nom, String email, String motif, Boolean confirmationAchat,
                      Boolean conditionsLues, Boolean eligible, BigDecimal montant, String commentaire, Boolean consentement) {}
    private record Billet(long id, long reservation, long concert, BigDecimal prix) {}
}
