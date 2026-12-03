package com.example.demo;

import com.example.demo.assistant.grpc.ConcertAssistant;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Données publiques lues en base pour chaque nouvelle question. */
@Service
public class CatalogueAssistant {
    private final JdbcTemplate jdbc;

    public CatalogueAssistant(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public List<ConcertAssistant> lire() {
        return jdbc.query(ConcertController.CONCERTS_PUBLIES + " ORDER BY date_concert, id", (ligne, index) ->
                ConcertAssistant.newBuilder()
                        .setId(ligne.getLong("id"))
                        .setTitre(texte(ligne.getString("titre")))
                        .setArtiste(texte(ligne.getString("artiste")))
                        .setGenre(texte(ligne.getString("genre")))
                        .setLieu(texte(ligne.getString("lieu")))
                        .setAdresse(texte(ligne.getString("adresse")))
                        .setDateConcert(ligne.getTimestamp("date_concert").toInstant().toString())
                        .setPrix(ligne.getBigDecimal("prix_billet").toPlainString())
                        .setStockDisponible(Math.max(0, ligne.getInt("stock_disponible")))
                        .setAPhoto(ligne.getBoolean("a_photo"))
                        .build());
    }

    private static String texte(String valeur) {
        return valeur == null ? "" : valeur;
    }
}
