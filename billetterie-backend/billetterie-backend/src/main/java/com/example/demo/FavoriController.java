package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.util.Map;
import java.util.List;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/favoris")
public class FavoriController {
    private final JdbcTemplate jdbc;

    public FavoriController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> lister(HttpServletRequest requete) {
        long client = exigerClient(requete);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(jdbc.queryForList(
                ConcertController.CONCERTS_PUBLIES + """
                        AND id IN (SELECT concert_id FROM favoris_concert WHERE utilisateur_id = ?)
                        ORDER BY date_concert, id
                        """, client));
    }

    @GetMapping("/{concertId}")
    public ResponseEntity<Map<String, Boolean>> lire(@PathVariable long concertId, HttpServletRequest requete) {
        long client = exigerClient(requete);
        boolean favori = Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS (SELECT 1 FROM favoris_concert WHERE utilisateur_id = ? AND concert_id = ?)
                """, Boolean.class, client, concertId));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of("favori", favori));
    }

    @PutMapping(path = "/{concertId}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Void> ajouter(@PathVariable long concertId, HttpServletRequest requete) {
        long client = exigerClient(requete);
        boolean publie = Boolean.TRUE.equals(jdbc.queryForObject("""
                WITH concert AS (
                    SELECT id FROM concerts WHERE id = ? AND statut = 'PUBLIE' AND supprime_le IS NULL
                ), ajout AS (
                    INSERT INTO favoris_concert (utilisateur_id, concert_id)
                    SELECT ?, id FROM concert
                    ON CONFLICT DO NOTHING
                )
                SELECT EXISTS (SELECT 1 FROM concert)
                """, Boolean.class, concertId, client));
        if (!publie) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Concert introuvable.");
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/{concertId}")
    public ResponseEntity<Void> retirer(@PathVariable long concertId, HttpServletRequest requete) {
        long client = exigerClient(requete);
        jdbc.update("DELETE FROM favoris_concert WHERE utilisateur_id = ? AND concert_id = ?", client, concertId);
        return ResponseEntity.noContent().build();
    }

    private long exigerClient(HttpServletRequest requete) {
        HttpSession session = requete.getSession(false);
        if (session == null || !(session.getAttribute("utilisateurId") instanceof Long id)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
        if (!"CLIENT".equals(session.getAttribute("typeCompte"))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN);
        }
        return id;
    }
}
