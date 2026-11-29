package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/notifications")
class NotificationController {
    private static final int LIMITE = 50;
    private static final String NOTIFICATIONS = """
            WITH commandes AS (
                SELECT r.id, r.achat_id, r.concert_id, r.statut, r.quantite, r.date_creation
                FROM reservations r
                WHERE r.client_id = :utilisateur AND r.achat_id IS NOT NULL
                  AND r.statut IN ('CONFIRMEE', 'ANNULEE')
            ), evenements AS (
                SELECT CONCAT('achat:', r.achat_id) AS cle, 'ACHAT' AS type,
                       CASE WHEN COUNT(DISTINCT c.id) = 1 THEN MIN(c.titre) END AS concert,
                       NULL AS zone, SUM(r.quantite) AS billets, NULL AS montant,
                       MIN(r.date_creation) AS cree_le, CAST(NULL AS timestamp with time zone) AS concert_le
                FROM commandes r JOIN concerts c ON c.id = r.concert_id
                GROUP BY r.achat_id
                UNION ALL
                SELECT CONCAT('remboursement:', b.id), 'REMBOURSEMENT', c.titre,
                       b.categorie, NULL, COALESCE(rb.montant_demande, b.prix), rb.accepte_le, NULL
                FROM commandes r JOIN billets b ON b.reservation_id = r.id
                JOIN remboursements rb ON rb.billet_id = b.id
                JOIN concerts c ON c.id = r.concert_id
                WHERE rb.accepte_le IS NOT NULL
                UNION ALL
                SELECT CONCAT('rappel:', c.id, ':', EXTRACT(EPOCH FROM c.date_concert)), 'RAPPEL', c.titre,
                       NULL, NULL, NULL,
                       GREATEST(c.date_concert - INTERVAL '72' HOUR, MIN(r.date_creation)), c.date_concert
                FROM commandes r JOIN concerts c ON c.id = r.concert_id
                WHERE r.statut = 'CONFIRMEE' AND c.date_concert > CURRENT_TIMESTAMP
                  AND c.date_concert <= CURRENT_TIMESTAMP + INTERVAL '72' HOUR
                  AND EXISTS (SELECT 1 FROM billets b WHERE b.reservation_id = r.id AND b.statut = 'EMIS')
                GROUP BY c.id, c.titre, c.date_concert
            )
            """;
    private final NamedParameterJdbcTemplate jdbc;

    NotificationController(NamedParameterJdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    public ResponseEntity<List<Notification>> lister(HttpServletRequest requete) {
        long utilisateur = exigerCompte(requete);
        var notifications = jdbc.query(NOTIFICATIONS + """
                SELECT e.*, l.cle IS NOT NULL AS lue
                FROM evenements e LEFT JOIN notifications_lues l
                    ON l.utilisateur_id = :utilisateur AND l.cle = e.cle
                ORDER BY e.cree_le DESC, e.cle DESC LIMIT :limite
                """, Map.of("utilisateur", utilisateur, "limite", LIMITE),
                (rs, index) -> new Notification(rs.getString("cle"), rs.getString("type"),
                        rs.getString("concert"), rs.getString("zone"), rs.getObject("billets", Long.class),
                        rs.getBigDecimal("montant"), rs.getObject("cree_le", OffsetDateTime.class),
                        rs.getObject("concert_le", OffsetDateTime.class), rs.getBoolean("lue")));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(notifications);
    }

    @PostMapping("/lues")
    public ResponseEntity<Void> marquerLues(@RequestBody List<String> cles, HttpServletRequest requete) {
        long utilisateur = exigerCompte(requete);
        if (cles == null || cles.isEmpty() || cles.size() > LIMITE
                || cles.stream().anyMatch(cle -> cle == null || cle.isBlank() || cle.length() > 100)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        jdbc.update("INSERT INTO notifications_lues (utilisateur_id, cle)\n" + NOTIFICATIONS + """
                SELECT :utilisateur, e.cle FROM evenements e WHERE e.cle IN (:cles)
                ON CONFLICT DO NOTHING
                """, Map.of("utilisateur", utilisateur, "cles", cles));
        return ResponseEntity.noContent().build();
    }

    private static long exigerCompte(HttpServletRequest requete) {
        var session = requete.getSession(false);
        if (session == null || !(session.getAttribute("utilisateurId") instanceof Long id)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        return id;
    }

    record Notification(String id, String type, String concert, String zone, Long billets, BigDecimal montant,
                        OffsetDateTime creeLe, OffsetDateTime concertLe, boolean lue) {}
}
