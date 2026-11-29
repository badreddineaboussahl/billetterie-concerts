package com.example.demo;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Pattern;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class InscriptionController {

    static final Pattern EMAIL = Pattern.compile("[^\\s@]+@[^\\s@]+\\.[^\\s@]+");
    private static final Pattern TELEPHONE = Pattern.compile("\\+?[0-9(). -]+");

    static boolean telephoneValide(String telephone) {
        if (telephone == null || telephone.isBlank()) return true;
        String numero = telephone.strip();
        long chiffres = numero.chars().filter(c -> c >= '0' && c <= '9').count();
        return numero.length() <= 30 && TELEPHONE.matcher(numero).matches() && chiffres >= 7 && chiffres <= 15;
    }

    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder motsDePasse = new BCryptPasswordEncoder();

    public InscriptionController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostMapping("/auth/register")
    public ResponseEntity<Map<String, Object>> inscrire(@RequestBody DemandeInscription demande) {
        if (demande.prenom() == null || demande.prenom().isBlank()
                || demande.nom() == null || demande.nom().isBlank()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Indique le prénom et le nom."));
        }

        String email = demande.email() == null ? "" : demande.email().strip().toLowerCase(Locale.ROOT);
        if (email.length() > 254 || !EMAIL.matcher(email).matches()) {
            return ResponseEntity.badRequest().body(Map.of("message", "Indique une adresse e-mail valide."));
        }

        String motDePasse = demande.motDePasse();
        if (!telephoneValide(demande.telephone())) {
            return ResponseEntity.badRequest().body(Map.of("message", "Indique un numéro de téléphone valide."));
        }
        if (motDePasse == null || motDePasse.isBlank() || motDePasse.length() < 8
                || motDePasse.getBytes(StandardCharsets.UTF_8).length > 72) {
            return ResponseEntity.badRequest().body(Map.of("message",
                    "Le mot de passe doit contenir au moins 8 caractères et au maximum 72 octets."));
        }

        var comptes = jdbc.queryForList("""
                INSERT INTO utilisateurs (prenom, nom, email, mot_de_passe_hache, telephone, type_compte)
                VALUES (?, ?, ?, ?, NULLIF(?, ''), 'CLIENT')
                ON CONFLICT (email) DO NOTHING
                RETURNING id, prenom, nom, email, type_compte, telephone
                """, demande.prenom().strip(), demande.nom().strip(), email, motsDePasse.encode(motDePasse),
                demande.telephone() == null ? "" : demande.telephone().strip());

        if (comptes.isEmpty()) {
            return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("message", "Un compte utilise déjà cette adresse e-mail."));
        }

        return ResponseEntity.status(HttpStatus.CREATED).body(comptes.getFirst());
    }

    public record DemandeInscription(String prenom, String nom, String email, String motDePasse, String telephone) {
    }
}
