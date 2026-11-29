package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class ArtisteController {
    private static final String PROFIL = """
            SELECT a.id, a.nom, a.discipline, a.photo_contenu IS NOT NULL AS a_photo,
                   COUNT(c.id) AS concerts_actifs
            FROM artistes a LEFT JOIN concerts c ON c.artiste_id = a.id
              AND c.statut = 'PUBLIE' AND c.supprime_le IS NULL
              AND c.date_concert > CURRENT_TIMESTAMP AND c.stock_disponible > 0
            """;
    private static final String GROUPER = " GROUP BY a.id, a.nom, a.discipline, (a.photo_contenu IS NOT NULL)";
    private final JdbcTemplate jdbc;

    ArtisteController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/artistes")
    public ResponseEntity<List<Map<String, Object>>> lister() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(jdbc.queryForList(PROFIL + GROUPER + " ORDER BY LOWER(a.nom), a.id"));
    }

    @GetMapping("/artistes/{id}")
    public ResponseEntity<Map<String, Object>> detail(@PathVariable long id) {
        var resultat = new LinkedHashMap<>(profil(id));
        resultat.put("concerts", jdbc.queryForList(ConcertController.CONCERTS_PUBLIES + """
                AND artiste_id = ? AND date_concert > CURRENT_TIMESTAMP AND stock_disponible > 0
                ORDER BY date_concert, id
                """, id));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(resultat);
    }

    @GetMapping("/artistes/{id}/photo")
    public ResponseEntity<byte[]> photo(@PathVariable long id) {
        return jdbc.query("SELECT photo_contenu, photo_type FROM artistes WHERE id = ? AND photo_contenu IS NOT NULL",
                        (rs, index) -> ResponseEntity.ok().contentType(MediaType.parseMediaType(rs.getString("photo_type")))
                                .cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff")
                                .body(rs.getBytes("photo_contenu")), id)
                .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    @PostMapping("/admin/artistes")
    public ResponseEntity<Map<String, Object>> ajouter(@RequestBody ArtisteSaisi saisie, HttpServletRequest requete) {
        AdminConcertController.exigerAdministrateur(requete);
        saisie.verifier();
        String nom = saisie.nom().strip();
        PhotoConcert photo = saisie.photo();
        try {
            var cle = new GeneratedKeyHolder();
            jdbc.update(connexion -> {
                var insertion = connexion.prepareStatement("""
                        INSERT INTO artistes (nom, nom_cle, discipline, photo_contenu, photo_type)
                        VALUES (?, LOWER(?), ?, ?, ?)
                        """, new String[]{"id"});
                insertion.setString(1, nom);
                insertion.setString(2, nom);
                insertion.setString(3, saisie.disciplineNettoyee());
                insertion.setBytes(4, photo == null ? null : photo.contenu());
                insertion.setString(5, photo == null ? null : photo.type());
                return insertion;
            }, cle);
            long id = cle.getKey().longValue();
            return ResponseEntity.status(HttpStatus.CREATED).body(profil(id));
        } catch (DuplicateKeyException erreur) {
            throw doublon();
        }
    }

    @Transactional
    @PutMapping("/admin/artistes/{id}")
    public Map<String, Object> modifier(@PathVariable long id, @RequestBody ArtisteSaisi saisie,
                                        HttpServletRequest requete) {
        AdminConcertController.exigerAdministrateur(requete);
        saisie.verifier();
        String nom = saisie.nom().strip();
        PhotoConcert photo = saisie.photo();
        try {
            int modifies = jdbc.update("""
                    UPDATE artistes SET nom = ?, nom_cle = LOWER(?), discipline = ?,
                        photo_contenu = COALESCE(?, photo_contenu), photo_type = COALESCE(?, photo_type)
                    WHERE id = ?
                    """, nom, nom, saisie.disciplineNettoyee(), photo == null ? null : photo.contenu(),
                    photo == null ? null : photo.type(), id);
            if (modifies == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
            jdbc.update("UPDATE concerts SET artiste = ? WHERE artiste_id = ? AND artiste <> ?", nom, id, nom);
            return profil(id);
        } catch (DuplicateKeyException erreur) {
            throw doublon();
        }
    }

    private Map<String, Object> profil(long id) {
        return jdbc.queryForList(PROFIL + " WHERE a.id = ?" + GROUPER, id).stream().findFirst()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Artiste introuvable."));
    }

    private static ResponseStatusException doublon() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "Un artiste porte déjà ce nom.");
    }

    record ArtisteSaisi(String nom, String discipline, String photoBase64) {
        void verifier() {
            if (nom == null || nom.isBlank() || nom.strip().length() > 150
                    || (discipline != null && discipline.strip().length() > 100)) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Vérifie le nom et la discipline.");
            }
        }

        String disciplineNettoyee() {
            return discipline == null || discipline.isBlank() ? null : discipline.strip();
        }

        PhotoConcert photo() {
            return photoBase64 == null ? null : PhotoConcert.decoder(photoBase64);
        }
    }
}
