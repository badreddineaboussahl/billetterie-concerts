package com.example.demo;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.Locale;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.MemoryCacheImageInputStream;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.server.ResponseStatusException;

record PhotoConcert(byte[] contenu, String type) {
    private static final int TAILLE_MAX = 4 * 1024 * 1024;
    private static final long PIXELS_MAX = 16_000_000;

    static PhotoConcert decoder(String base64) {
        if (base64.length() > 4 * ((TAILLE_MAX + 2) / 3)) {
            throw tropGrande();
        }
        try {
            byte[] octets = Base64.getDecoder().decode(base64);
            if (octets.length > TAILLE_MAX) {
                throw tropGrande();
            }
            try (var flux = new MemoryCacheImageInputStream(new ByteArrayInputStream(octets))) {
                var lecteurs = ImageIO.getImageReaders(flux);
                if (!lecteurs.hasNext()) {
                    throw invalide();
                }
                ImageReader lecteur = lecteurs.next();
                try {
                    String format = lecteur.getFormatName().toLowerCase(Locale.ROOT);
                    String type = switch (format) {
                        case "jpeg", "jpg" -> MediaType.IMAGE_JPEG_VALUE;
                        case "png" -> MediaType.IMAGE_PNG_VALUE;
                        default -> throw invalide();
                    };
                    lecteur.setInput(flux, true, true);
                    if ((long) lecteur.getWidth(0) * lecteur.getHeight(0) > PIXELS_MAX) {
                        throw tropGrande();
                    }
                    var sortie = new ByteArrayOutputStream();
                    if (!ImageIO.write(lecteur.read(0), format, sortie)) {
                        throw invalide();
                    }
                    if (sortie.size() > TAILLE_MAX) {
                        throw tropGrande();
                    }
                    return new PhotoConcert(sortie.toByteArray(), type);
                } finally {
                    lecteur.dispose();
                }
            }
        } catch (IOException | IllegalArgumentException erreur) {
            throw invalide();
        }
    }

    private static ResponseStatusException invalide() {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choisis une image JPEG ou PNG valide.");
    }

    private static ResponseStatusException tropGrande() {
        return new ResponseStatusException(HttpStatus.CONTENT_TOO_LARGE, "La photo dépasse 4 Mo ou 16 mégapixels.");
    }
}
