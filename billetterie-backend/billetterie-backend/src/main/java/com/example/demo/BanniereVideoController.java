package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
class BanniereVideoController {
    private static final long TAILLE_MAX = 50L * 1024 * 1024;
    private final JdbcTemplate jdbc;

    BanniereVideoController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @GetMapping("/videos")
    List<Map<String, Object>> lister() {
        return jdbc.queryForList("SELECT id, titre FROM bannieres_videos WHERE supprime_le IS NULL ORDER BY id DESC");
    }

    @GetMapping("/videos/{id}/contenu")
    ResponseEntity<Resource> lire(@PathVariable long id) {
        Resource video = jdbc.query("""
                SELECT contenu, ressource FROM bannieres_videos WHERE id = ? AND supprime_le IS NULL
                """, (rs, index) -> {
                    String ressource = rs.getString("ressource");
                    return ressource == null ? (Resource) new ByteArrayResource(rs.getBytes("contenu"))
                            : new ClassPathResource(ressource);
                }, id).stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("video/mp4"))
                .cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff").body(video);
    }

    @PostMapping(value = "/admin/videos", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, Object> ajouter(@RequestParam String titre, @RequestParam MultipartFile video,
                                HttpServletRequest requete) throws IOException {
        AdminConcertController.exigerAdministrateur(requete);
        if (titre.isBlank() || titre.strip().length() > 150 || video.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Renseigne le titre et une vidéo MP4.");
        }
        if (video.getSize() > TAILLE_MAX) throw new ResponseStatusException(HttpStatus.CONTENT_TOO_LARGE);
        byte[] contenu = video.getBytes();
        if (contenu.length < 12 || contenu[4] != 'f' || contenu[5] != 't'
                || contenu[6] != 'y' || contenu[7] != 'p') {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choisis une vidéo au format MP4.");
        }
        return jdbc.queryForMap("""
                INSERT INTO bannieres_videos (titre, contenu) VALUES (?, ?) RETURNING id, titre
                """, titre.strip(), contenu);
    }

    @DeleteMapping("/admin/videos/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void supprimer(@PathVariable long id, HttpServletRequest requete) {
        AdminConcertController.exigerAdministrateur(requete);
        if (jdbc.update("""
                UPDATE bannieres_videos SET supprime_le = CURRENT_TIMESTAMP
                WHERE id = ? AND supprime_le IS NULL
                """, id) == 0) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}
