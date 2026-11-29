package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.TreeMap;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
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
class AchatController {
    private static final String TARIF_GENERAL = "Tarif général";
    private static final int MAX_BILLETS = 50;
    private static final BigDecimal MONTANT_MAX = new BigDecimal("9999999999.99");
    private final JdbcTemplate jdbc;

    AchatController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional
    @PostMapping("/achats")
    public Recu payer(@RequestBody Commande commande, HttpServletRequest requete) {
        long client = exigerClient(requete);
        var groupes = verifier(commande);
        String methode = switch (commande.carte() == null ? "" : commande.carte()) {
            case "" -> "SIMULE";
            case "VISA" -> "SIMULE_VISA";
            case "MASTERCARD" -> "SIMULE_MASTERCARD";
            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        };
        int nouvelAchat = jdbc.update("INSERT INTO achats (id, client_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
                commande.id(), client);
        if (nouvelAchat == 0) {
            Long proprietaire = jdbc.queryForObject("SELECT client_id FROM achats WHERE id = ?", Long.class, commande.id());
            if (proprietaire == null || proprietaire != client) throw conflit();
            return recu(commande.id());
        }

        for (var groupe : groupes.entrySet()) {
            acheterConcert(commande.id(), client, groupe.getKey(), groupe.getValue(), methode);
        }
        return recu(commande.id());
    }

    private static TreeMap<Long, List<Ligne>> verifier(Commande commande) {
        if (commande.id() == null || commande.lignes() == null || commande.lignes().isEmpty()
                || commande.lignes().size() > MAX_BILLETS) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        }
        var groupes = new TreeMap<Long, List<Ligne>>();
        var cles = new HashSet<CleZone>();
        int total = 0;
        for (var ligne : commande.lignes()) {
            if (ligne == null || ligne.concertId() < 1 || ligne.zone() == null || ligne.zone().isBlank()
                    || ligne.zone().length() > 80 || ligne.quantite() < 1 || ligne.quantite() > MAX_BILLETS
                    || ligne.prix() == null || ligne.prix().signum() < 0
                    || !cles.add(new CleZone(ligne.concertId(), ligne.zone().toLowerCase(Locale.ROOT)))) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
            }
            total += ligne.quantite();
            groupes.computeIfAbsent(ligne.concertId(), id -> new ArrayList<>()).add(ligne);
        }
        if (total > MAX_BILLETS) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);
        return groupes;
    }

    private void acheterConcert(UUID achat, long client, long id, List<Ligne> lignes, String methode) {
        var concert = jdbc.query("""
                SELECT administrateur_id, stock_disponible, prix_billet
                FROM concerts WHERE id = ? AND statut = 'PUBLIE' AND supprime_le IS NULL
                  AND date_concert > CURRENT_TIMESTAMP
                FOR UPDATE
                """, (rs, i) -> new Concert(rs.getLong(1), rs.getInt(2), rs.getBigDecimal(3)), id)
                .stream().findFirst().orElseThrow(AchatController::conflit);
        int quantite = lignes.stream().mapToInt(Ligne::quantite).sum();
        if (quantite > concert.stock()) throw conflit();

        var zones = ConcertController.lireZonesDisponibles(jdbc, id);
        BigDecimal montant = BigDecimal.ZERO;
        for (var ligne : lignes) {
            BigDecimal prix;
            if (zones.isEmpty() && TARIF_GENERAL.equals(ligne.zone())) {
                prix = concert.prix();
            } else {
                var zone = zones.stream().filter(z -> ligne.zone().equals(z.get("nom"))).findFirst()
                        .orElseThrow(AchatController::conflit);
                Integer places = (Integer) zone.get("stock_disponible");
                if (places != null && ligne.quantite() > places) throw conflit();
                prix = (BigDecimal) zone.get("prix");
            }
            if (prix.compareTo(ligne.prix()) != 0) throw conflit();
            montant = montant.add(prix.multiply(BigDecimal.valueOf(ligne.quantite())));
        }
        if (montant.compareTo(MONTANT_MAX) > 0) throw new ResponseStatusException(HttpStatus.BAD_REQUEST);

        Long commande = jdbc.queryForObject("""
                INSERT INTO reservations (achat_id, client_id, administrateur_id, concert_id, expire_le,
                                          quantite, montant_total, statut)
                VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP + INTERVAL '15 minutes', ?, ?, 'CONFIRMEE')
                RETURNING id
                """, Long.class, achat, client, concert.administrateur(), id, quantite, montant);
        jdbc.update("""
                INSERT INTO tentatives_paiement (reservation_id, montant, methode, statut)
                VALUES (?, ?, ?, 'ACCEPTE')
                """, commande, montant, methode);
        for (var ligne : lignes) {
            for (int i = 0; i < ligne.quantite(); i++) {
                jdbc.update("INSERT INTO billets (reservation_id, numero_billet, categorie, prix) VALUES (?, ?, ?, ?)",
                        commande, UUID.randomUUID().toString(), ligne.zone(), ligne.prix());
            }
        }
        jdbc.update("UPDATE concerts SET stock_disponible = stock_disponible - ? WHERE id = ?", quantite, id);
    }

    @GetMapping("/achats/billets")
    public ResponseEntity<List<BilletClient>> mesBillets(HttpServletRequest requete) {
        long client = exigerClient(requete);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(lireBillets(jdbc, client));
    }

    static List<BilletClient> lireBillets(JdbcTemplate jdbc, long client) {
        return jdbc.query("""
                SELECT c.titre, c.lieu, c.date_concert, b.categorie, b.numero_billet, b.prix, b.statut,
                       b.statut = 'EMIS' AND c.date_concert > CURRENT_TIMESTAMP AS annulable,
                       CASE WHEN rb.accepte_le IS NOT NULL THEN 'ACCEPTE'
                            WHEN rb.refuse_le IS NOT NULL THEN 'REFUSE'
                            WHEN rb.billet_id IS NOT NULL THEN 'EN_ATTENTE' END AS remboursement,
                       r.date_creation AS achat_le, c.id, c.photo_contenu IS NOT NULL AS a_photo,
                       r.statut = 'CONFIRMEE' AND b.statut = 'EMIS' AS telechargeable,
                       c.statut = 'PUBLIE' AND c.supprime_le IS NULL AS concert_accessible
                FROM billets b
                JOIN reservations r ON r.id = b.reservation_id
                JOIN concerts c ON c.id = r.concert_id
                LEFT JOIN remboursements rb ON rb.billet_id = b.id
                WHERE r.client_id = ? AND r.achat_id IS NOT NULL AND r.statut IN ('CONFIRMEE', 'ANNULEE')
                ORDER BY r.date_creation DESC, b.id
                """, (rs, i) -> new BilletClient(rs.getString(1), rs.getString(2),
                rs.getObject(3, OffsetDateTime.class), rs.getString(4),
                rs.getString(5), rs.getBigDecimal(6), rs.getString(7),
                rs.getBoolean(8), rs.getString(9), rs.getObject(10, OffsetDateTime.class),
                rs.getLong(11), rs.getBoolean(12), rs.getBoolean(13), rs.getBoolean(14)), client);
    }

    @GetMapping("/achats/billets/{reference}/pdf")
    public ResponseEntity<byte[]> telechargerBillet(@PathVariable UUID reference, HttpServletRequest requete)
            throws IOException {
        long client = exigerClient(requete);
        var billet = jdbc.query("""
                SELECT c.titre, b.categorie, b.prix, c.date_concert, c.lieu, c.photo_contenu
                FROM billets b JOIN reservations r ON r.id = b.reservation_id
                JOIN concerts c ON c.id = r.concert_id
                WHERE b.numero_billet = ? AND r.client_id = ? AND r.achat_id IS NOT NULL
                  AND r.statut = 'CONFIRMEE' AND b.statut = 'EMIS'
                """, (rs, i) -> new BilletPdf.Donnees(reference.toString(), rs.getString(1), rs.getString(2),
                rs.getBigDecimal(3), rs.getObject(4, OffsetDateTime.class), rs.getString(5), rs.getBytes(6)),
                reference.toString(), client).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return ResponseEntity.ok().contentType(MediaType.APPLICATION_PDF).cacheControl(CacheControl.noStore())
                .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment()
                        .filename("billet-" + reference + ".pdf").build().toString())
                .body(BilletPdf.generer(billet));
    }

    static long exigerClient(HttpServletRequest requete) {
        var session = requete.getSession(false);
        if (session == null || !(session.getAttribute("utilisateurId") instanceof Long client)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        if (!"CLIENT".equals(session.getAttribute("typeCompte"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        return client;
    }

    private Recu recu(UUID achat) {
        var billets = jdbc.query("""
                SELECT c.titre, b.categorie, b.numero_billet, b.prix FROM billets b
                JOIN reservations r ON r.id = b.reservation_id JOIN concerts c ON c.id = r.concert_id
                WHERE r.achat_id = ? ORDER BY b.id
                """, (rs, i) -> new Billet(rs.getString(1), rs.getString(2), rs.getString(3), rs.getBigDecimal(4)), achat);
        return jdbc.queryForObject("""
                SELECT MIN(p.date_tentative) AS date_paiement, MIN(p.methode) AS methode, SUM(p.montant) AS montant
                FROM tentatives_paiement p JOIN reservations r ON r.id = p.reservation_id
                WHERE r.achat_id = ? AND p.statut = 'ACCEPTE'
                """, (rs, i) -> new Recu(achat, rs.getObject("date_paiement", OffsetDateTime.class),
                rs.getString("methode"), rs.getBigDecimal("montant"), billets), achat);
    }

    private static ResponseStatusException conflit() {
        return new ResponseStatusException(HttpStatus.CONFLICT);
    }

    record Commande(UUID id, List<Ligne> lignes, String carte) {}
    record Ligne(long concertId, String zone, int quantite, BigDecimal prix) {}
    record CleZone(long concertId, String zone) {}
    record Concert(long administrateur, int stock, BigDecimal prix) {}
    record Billet(String concert, String zone, String numero, BigDecimal prix) {}
    record BilletClient(String concert, String lieu, OffsetDateTime date, String zone,
                        String numero, BigDecimal prix, String statut, boolean annulable, String remboursement,
                        OffsetDateTime achatLe, long concertId, boolean aPhoto, boolean telechargeable,
                        boolean concertAccessible) {}
    record Recu(UUID id, OffsetDateTime datePaiement, String methode, BigDecimal montant, List<Billet> billets) {}
}
