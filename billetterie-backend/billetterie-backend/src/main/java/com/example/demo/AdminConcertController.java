package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/admin")
public class AdminConcertController {
    private static final String COLONNES = """
            id, titre, artiste, artiste_id, genre, description, date_concert, lieu, adresse, latitude, longitude,
            prix_billet, capacite, stock_disponible, statut, photo_contenu IS NOT NULL AS a_photo
            """;
    private static final BigDecimal PRIX_MAX = new BigDecimal("9999999999.99");
    private static final Set<String> GENRES = Set.of("rap-hip-hop", "chaabi", "gnawa", "electro-dj");
    private final JdbcTemplate jdbc;

    public AdminConcertController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    @GetMapping("/concerts")
    public ResponseEntity<List<Map<String, Object>>> lister(HttpServletRequest requete) {
        exigerAdministrateur(requete);
        var concerts = jdbc.queryForList("SELECT " + COLONNES + " FROM concerts WHERE supprime_le IS NULL ORDER BY date_concert, id");
        var zonesParConcert = new HashMap<Long, List<ZoneSaisie>>();
        jdbc.query("SELECT concert_id, nom, prix, capacite FROM zones_concert ORDER BY concert_id, position", ligne -> {
            zonesParConcert.computeIfAbsent(ligne.getLong("concert_id"), id -> new ArrayList<>())
                    .add(new ZoneSaisie(ligne.getString("nom"), ligne.getBigDecimal("prix"),
                            ligne.getObject("capacite", Integer.class)));
        });
        for (var concert : concerts) {
            concert.put("zones", zonesParConcert.getOrDefault((Long) concert.get("id"), List.of()));
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(concerts);
    }

    @GetMapping("/concerts/{id}/zones")
    public List<Map<String, Object>> zones(@PathVariable long id, HttpServletRequest requete) {
        exigerAdministrateur(requete);
        if (!Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM concerts WHERE id = ? AND supprime_le IS NULL)", Boolean.class, id))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Concert introuvable.");
        }
        return ConcertController.lireZones(jdbc, id);
    }

    @DeleteMapping("/concerts/{id}")
    public ResponseEntity<Void> supprimer(@PathVariable long id, HttpServletRequest requete) {
        exigerAdministrateur(requete);
        int modifies = jdbc.update("UPDATE concerts SET supprime_le = COALESCE(supprime_le, CURRENT_TIMESTAMP) WHERE id = ?", id);
        if (modifies == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Concert introuvable.");
        return ResponseEntity.noContent().build();
    }

    @Transactional
    @PostMapping(path = "/concerts", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> ajouter(
            @RequestBody ConcertSaisi saisie, HttpServletRequest requete) {
        long administrateurId = exigerAdministrateur(requete);
        int capacite = saisie.validerEtCalculerCapacite();
        ArtisteReference artiste = artiste(saisie);
        PhotoConcert photo = saisie.photo();
        Map<String, Object> concert = jdbc.queryForMap("""
                INSERT INTO concerts (administrateur_id, titre, artiste, artiste_id, genre, description,
                                      date_concert, lieu, prix_billet, capacite, stock_disponible,
                                      photo_contenu, photo_type, adresse, latitude, longitude)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING
                """ + COLONNES, administrateurId, saisie.titre().strip(), artiste.nom(), artiste.id(), saisie.genre(),
                saisie.description().strip(), saisie.dateConcert(), saisie.lieu().strip(),
                saisie.prixBillet(), capacite, capacite,
                photo == null ? null : photo.contenu(), photo == null ? null : photo.type(),
                saisie.adresse(), saisie.latitude(), saisie.longitude());
        enregistrerZones((Long) concert.get("id"), saisie.zones());
        concert.put("zones", ConcertController.lireZones(jdbc, (Long) concert.get("id")));
        return ResponseEntity.status(HttpStatus.CREATED).body(concert);
    }

    @Transactional
    @PutMapping(path = "/concerts/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> modifier(@PathVariable long id,
            @RequestBody ConcertSaisi saisie, HttpServletRequest requete) {
        exigerAdministrateur(requete);
        int capacite = saisie.validerEtCalculerCapacite();
        ArtisteReference artiste = artiste(saisie);
        PhotoConcert photo = saisie.photo();
        if (saisie.zones() == null) {
            // Verrouille le concert avant de lire les capacités conservées par cette modification.
            jdbc.queryForList("SELECT id FROM concerts WHERE id = ? FOR UPDATE", id);
            Integer capaciteZones = jdbc.queryForObject(
                    "SELECT SUM(capacite)::integer FROM zones_concert WHERE concert_id = ?", Integer.class, id);
            if (capaciteZones != null) capacite = capaciteZones;
        }
        // La différence capacité - stock représente les places déjà attribuées.
        List<Map<String, Object>> concerts = jdbc.queryForList("""
                UPDATE concerts
                SET titre = ?, artiste = ?, artiste_id = ?, genre = COALESCE(?, genre), description = ?, date_concert = ?, lieu = ?,
                    prix_billet = ?, capacite = ?, stock_disponible = ? - (capacite - stock_disponible),
                    photo_contenu = COALESCE(?, photo_contenu), photo_type = COALESCE(?, photo_type),
                    adresse = CASE WHEN ? THEN NULLIF(?, '') ELSE adresse END,
                    latitude = CASE WHEN ? THEN ? ELSE latitude END,
                    longitude = CASE WHEN ? THEN ? ELSE longitude END
                WHERE id = ? AND supprime_le IS NULL AND ? >= capacite - stock_disponible
                RETURNING
                """ + COLONNES, saisie.titre().strip(), artiste.nom(), artiste.id(), saisie.genre(),
                saisie.description().strip(), saisie.dateConcert(), saisie.lieu().strip(),
                saisie.prixBillet(), capacite, capacite,
                photo == null ? null : photo.contenu(), photo == null ? null : photo.type(),
                saisie.adresse() != null, saisie.adresse(),
                saisie.localisationFournie(), saisie.latitude(),
                saisie.localisationFournie(), saisie.longitude(),
                id, capacite);
        if (!concerts.isEmpty()) {
            verifierPlacesVendues(id, saisie.zones());
            enregistrerZones(id, saisie.zones());
            var concert = concerts.getFirst();
            concert.put("zones", ConcertController.lireZones(jdbc, id));
            return concert;
        }
        if (Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM concerts WHERE id = ? AND supprime_le IS NULL)", Boolean.class, id))) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "La capacité doit couvrir les places déjà attribuées.");
        }
        throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Concert introuvable.");
    }

    private ArtisteReference artiste(ConcertSaisi saisie) {
        boolean parId = saisie.artisteId() != null;
        String filtre = parId ? "id = ?" : "nom_cle = LOWER(?)";
        var trouve = jdbc.query("SELECT id, nom FROM artistes WHERE " + filtre + " FOR UPDATE",
                (rs, index) -> new ArtisteReference(rs.getLong(1), rs.getString(2)),
                parId ? saisie.artisteId() : saisie.artiste().strip()).stream().findFirst();
        if (trouve.isPresent()) return trouve.get();
        if (parId) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Sélectionne un artiste enregistré.");
        return new ArtisteReference(null, saisie.artiste().strip());
    }

    private record ArtisteReference(Long id, String nom) {}

    private void verifierPlacesVendues(long id, List<ZoneSaisie> zones) {
        if (zones == null) return;
        for (var vente : jdbc.queryForList("""
                SELECT lower(b.categorie) AS zone, COUNT(*) AS nombre
                FROM billets b JOIN reservations r ON r.id = b.reservation_id
                WHERE r.concert_id = ? AND r.achat_id IS NOT NULL AND b.statut = 'EMIS'
                  AND b.categorie <> 'Tarif général'
                GROUP BY lower(b.categorie)
                """, id)) {
            long nombre = (Long) vente.get("nombre");
            boolean couverte = zones.stream().anyMatch(zone ->
                    zone.nom().strip().toLowerCase(Locale.ROOT).equals(vente.get("zone"))
                    && (zone.capacite() == null || zone.capacite() >= nombre));
            if (!couverte) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Chaque zone doit couvrir les places déjà vendues.");
            }
        }
    }

    private void enregistrerZones(long id, List<ZoneSaisie> zones) {
        if (zones == null) return;
        jdbc.update("DELETE FROM zones_concert WHERE concert_id = ?", id);
        for (int position = 0; position < zones.size(); position++) {
            ZoneSaisie zone = zones.get(position);
            jdbc.update("INSERT INTO zones_concert (concert_id, position, nom, prix, capacite) VALUES (?, ?, ?, ?, ?)",
                    id, position, zone.nom().strip(), zone.prix(), zone.capacite());
        }
    }

    @GetMapping("/concerts/{id}/photo")
    public ResponseEntity<byte[]> photo(@PathVariable long id, HttpServletRequest requete) {
        exigerAdministrateur(requete);
        return ConcertController.servirPhoto(jdbc, id, false);
    }

    @PostMapping(path = "/concerts/{id}/publier", consumes = MediaType.APPLICATION_JSON_VALUE)
    public Map<String, Object> publier(@PathVariable long id, HttpServletRequest requete) {
        exigerAdministrateur(requete);
        var concert = jdbc.queryForList("UPDATE concerts SET statut = 'PUBLIE' WHERE id = ? AND supprime_le IS NULL RETURNING "
                + COLONNES, id).stream().findFirst().orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Concert introuvable."));
        concert.put("zones", ConcertController.lireZones(jdbc, id));
        return concert;
    }

    @GetMapping("/apercu")
    public ResponseEntity<Map<String, Object>> apercu(HttpServletRequest requete) {
        exigerAdministrateur(requete);
        Map<String, Object> chiffres = jdbc.queryForMap("""
                SELECT
                    (SELECT COUNT(*) FROM concerts WHERE statut = 'PUBLIE' AND supprime_le IS NULL) AS publies,
                    (SELECT COUNT(*) FROM concerts WHERE statut = 'BROUILLON' AND supprime_le IS NULL) AS brouillons,
                    (SELECT COUNT(*) FROM utilisateurs WHERE type_compte = 'CLIENT') AS clients,
                    COUNT(*) AS reservations,
                    COUNT(*) FILTER (WHERE statut = 'EN_ATTENTE') AS en_attente,
                    COUNT(*) FILTER (WHERE statut = 'CONFIRMEE') AS confirmees,
                    COUNT(*) FILTER (WHERE statut = 'EXPIREE') AS expirees,
                    COUNT(*) FILTER (WHERE statut = 'ANNULEE') AS annulees
                FROM reservations
                """);
        List<Map<String, Object>> prochains = jdbc.queryForList("""
                SELECT id, titre, artiste, lieu, date_concert, stock_disponible
                FROM concerts WHERE statut = 'PUBLIE' AND supprime_le IS NULL AND date_concert >= CURRENT_TIMESTAMP
                ORDER BY date_concert, id LIMIT 5
                """);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(Map.of("chiffres", chiffres, "prochains", prochains));
    }

    @GetMapping("/reservations")
    public ResponseEntity<List<Map<String, Object>>> reservations(HttpServletRequest requete) {
        exigerAdministrateur(requete);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(jdbc.queryForList("""
                SELECT r.id, r.date_creation, r.quantite, r.montant_total, r.statut, c.titre,
                       u.prenom, u.nom
                FROM reservations r
                JOIN concerts c ON c.id = r.concert_id
                JOIN utilisateurs u ON u.id = r.client_id
                ORDER BY r.date_creation DESC, r.id DESC
                """));
    }

    @GetMapping("/utilisateurs")
    public ResponseEntity<List<Map<String, Object>>> utilisateurs(HttpServletRequest requete) {
        exigerAdministrateur(requete);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(jdbc.queryForList("""
                SELECT id, prenom, nom, email, type_compte
                FROM utilisateurs ORDER BY nom, prenom, id
                """));
    }

    static long exigerAdministrateur(HttpServletRequest requete) {
        HttpSession session = requete.getSession(false);
        if (session == null || !(session.getAttribute("utilisateurId") instanceof Long id)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Connecte-toi pour accéder à cet espace.");
        }
        if (!"ADMINISTRATEUR".equals(session.getAttribute("typeCompte"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Cet espace est réservé aux administrateurs.");
        }
        return id;
    }

    public record ZoneSaisie(String nom, BigDecimal prix, Integer capacite) {
    }

    public record ConcertSaisi(String titre, String artiste, String description,
                               OffsetDateTime dateConcert, String lieu, BigDecimal prixBillet,
                               Integer capacite, String photoBase64, String adresse,
                               BigDecimal latitude, BigDecimal longitude, List<ZoneSaisie> zones,
                               Long artisteId, String genre) {
        PhotoConcert photo() {
            return photoBase64 == null ? null : PhotoConcert.decoder(photoBase64);
        }

        int validerEtCalculerCapacite() {
            if (invalide(titre, 150) || (artisteId == null && invalide(artiste, 150)) || invalide(lieu, 200)
                    || invalide(description, 3000) || dateConcert == null || prixInvalide(prixBillet)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Les informations du concert sont invalides.");
            }
            if (genre != null && !GENRES.contains(genre)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Type de concert invalide.");
            }
            if ((adresse != null && adresse.length() > 300)
                    || (latitude == null) != (longitude == null)
                    || (latitude != null && (latitude.abs().compareTo(BigDecimal.valueOf(85)) > 0
                    || longitude.abs().compareTo(BigDecimal.valueOf(180)) > 0))) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La localisation est invalide.");
            }
            long total = 0;
            int capacitesRenseignees = 0;
            if (zones != null) {
                var noms = new HashSet<String>();
                if (zones.size() > 20) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Saisis au maximum 20 zones.");
                }
                for (ZoneSaisie zone : zones) {
                    if (zone == null || invalide(zone.nom(), 80) || prixInvalide(zone.prix())
                            || !noms.add(zone.nom().strip().toLowerCase(Locale.ROOT))) {
                        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vérifie les noms et tarifs des zones.");
                    }
                    if (zone.capacite() != null) {
                        if (zone.capacite() < 0) {
                            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La capacité d’une zone doit être positive ou nulle.");
                        }
                        capacitesRenseignees++;
                        total += zone.capacite();
                    }
                }
            }
            if (capacitesRenseignees > 0) {
                if (capacitesRenseignees != zones.size() || total < 1 || total > Integer.MAX_VALUE) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vérifie les capacités des zones.");
                }
                return (int) total;
            }
            if (capacite == null || capacite < 1) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "La capacité totale doit être positive.");
            }
            return capacite;
        }

        boolean localisationFournie() {
            return adresse != null || latitude != null;
        }

        private static boolean prixInvalide(BigDecimal prix) {
            return prix == null || prix.signum() < 0 || prix.compareTo(PRIX_MAX) > 0
                    || prix.stripTrailingZeros().scale() > 2;
        }

        private static boolean invalide(String valeur, int maximum) {
            return valeur == null || valeur.isBlank() || valeur.strip().length() > maximum;
        }
    }
}
