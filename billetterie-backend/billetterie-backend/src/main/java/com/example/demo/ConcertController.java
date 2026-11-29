package com.example.demo;

import java.util.List;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class ConcertController {

    static final String CONCERTS_PUBLIES = """
            SELECT id, titre, artiste, artiste_id, genre, description, date_concert, lieu, adresse, latitude, longitude,
                   prix_billet, stock_disponible, photo_contenu IS NOT NULL AS a_photo,
                   COALESCE((SELECT MIN(prix) FROM zones_concert WHERE concert_id = concerts.id), prix_billet) AS prix_minimum
            FROM concerts WHERE statut = 'PUBLIE' AND supprime_le IS NULL
            """;
    private final JdbcTemplate jdbc;

    public ConcertController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/concerts")
    public List<Map<String, Object>> listerConcerts() {
        return jdbc.queryForList(CONCERTS_PUBLIES + " ORDER BY date_concert, id");
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    @GetMapping("/concerts/{id}")
    public Map<String, Object> detail(@PathVariable long id) {
        var concert = new LinkedHashMap<>(jdbc.queryForList(CONCERTS_PUBLIES + " AND id = ?", id).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Concert introuvable.")));
        concert.put("zones", lireZonesDisponibles(jdbc, id));
        concert.put("similaires", jdbc.queryForList(CONCERTS_PUBLIES + """
                 AND id <> ? AND date_concert >= CURRENT_TIMESTAMP
                 ORDER BY (LOWER(artiste) = LOWER(?)) DESC, (LOWER(lieu) = LOWER(?)) DESC, date_concert, id
                 LIMIT 4
                """, id, concert.get("artiste"), concert.get("lieu")));
        return concert;
    }

    static List<Map<String, Object>> lireZones(JdbcTemplate jdbc, long id) {
        return jdbc.queryForList("SELECT nom, prix, capacite FROM zones_concert WHERE concert_id = ? ORDER BY position", id);
    }

    static List<Map<String, Object>> lireZonesDisponibles(JdbcTemplate jdbc, long id) {
        return jdbc.queryForList("""
                SELECT z.nom, z.prix, z.capacite,
                       CASE WHEN z.capacite IS NOT NULL THEN
                           LEAST(c.stock_disponible, GREATEST(0, z.capacite - COALESCE(v.quantite, 0)))::integer
                       END AS stock_disponible
                FROM zones_concert z JOIN concerts c ON c.id = z.concert_id
                LEFT JOIN (
                    SELECT lower(b.categorie) AS zone, COUNT(*) AS quantite
                    FROM billets b JOIN reservations r ON r.id = b.reservation_id
                    WHERE r.concert_id = ? AND r.achat_id IS NOT NULL AND b.statut = 'EMIS'
                    GROUP BY lower(b.categorie)
                ) v ON v.zone = lower(z.nom)
                WHERE z.concert_id = ? ORDER BY z.position
                """, id, id);
    }

    @GetMapping("/concerts/{id}/photo")
    public ResponseEntity<byte[]> photo(@PathVariable long id) {
        return servirPhoto(jdbc, id, true);
    }

    static ResponseEntity<byte[]> servirPhoto(JdbcTemplate jdbc, long id, boolean publie) {
        String sql = "SELECT photo_contenu, photo_type FROM concerts WHERE id = ? AND photo_contenu IS NOT NULL AND supprime_le IS NULL";
        if (publie) {
            sql += " AND statut = 'PUBLIE'";
        }
        return jdbc.query(sql, (ligne, index) -> ResponseEntity.ok()
                        .contentType(MediaType.parseMediaType(ligne.getString("photo_type")))
                        .cacheControl(CacheControl.noStore())
                        .header("X-Content-Type-Options", "nosniff")
                        .body(ligne.getBytes("photo_contenu")), id).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Photo introuvable."));
    }
}
