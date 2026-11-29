package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.LinkedHashMap;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class ConnexionController {

    private final JdbcTemplate jdbc;
    private final BCryptPasswordEncoder motsDePasse = new BCryptPasswordEncoder();
    private final String hachageFictif = motsDePasse.encode("verification-pour-un-compte-inconnu");

    public ConnexionController(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @PostMapping(path = "/auth/login", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> connecter(
            @RequestBody DemandeConnexion demande, HttpServletRequest requete) {
        String email = demande.email() == null ? "" : demande.email().strip().toLowerCase(Locale.ROOT);
        String motDePasse = demande.motDePasse();
        if (email.isEmpty() || email.length() > 254 || motDePasse == null || motDePasse.isBlank()
                || motDePasse.getBytes(StandardCharsets.UTF_8).length > 72) {
            return ResponseEntity.badRequest()
                    .body(Map.of("message", "Renseigne une adresse e-mail et un mot de passe valides."));
        }

        Compte compte = jdbc.query("""
                SELECT id, prenom, nom, email, type_compte, mot_de_passe_hache, telephone
                FROM utilisateurs
                WHERE email = ?
                """, (ligne, index) -> new Compte(
                ligne.getLong("id"), ligne.getString("prenom"), ligne.getString("nom"),
                ligne.getString("email"), ligne.getString("type_compte"),
                ligne.getString("mot_de_passe_hache"), ligne.getString("telephone")), email).stream().findFirst().orElse(null);

        String hachage = compte == null ? hachageFictif : compte.motDePasseHache();
        boolean motDePasseCorrect = motsDePasse.matches(motDePasse, hachage);
        if (compte == null || !motDePasseCorrect) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body(Map.of("message", "Adresse e-mail ou mot de passe incorrect."));
        }

        HttpSession ancienneSession = requete.getSession(false);
        if (ancienneSession != null) {
            ancienneSession.invalidate();
        }
        HttpSession session = requete.getSession(true);
        session.setAttribute("utilisateurId", compte.id());
        session.setAttribute("typeCompte", compte.typeCompte());
        Profil profil = new Profil(compte.id(), compte.prenom(), compte.nom(), compte.email(), compte.typeCompte(), compte.telephone());
        session.setAttribute("profil", profil);

        return ResponseEntity.ok(profil.reponse());
    }

    @PutMapping(path = "/auth/profil", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> modifierProfil(
            @RequestBody DemandeProfil demande, HttpServletRequest requete) {
        HttpSession session = requete.getSession(false);
        if (session == null || !(session.getAttribute("profil") instanceof Profil profil)) {
            return erreur(HttpStatus.UNAUTHORIZED, "Reconnecte-toi pour modifier ton profil.");
        }
        if (!"CLIENT".equals(profil.typeCompte())) {
            return erreur(HttpStatus.FORBIDDEN, "Ce formulaire est réservé aux clients.");
        }
        String prenom = demande.prenom() == null ? "" : demande.prenom().strip();
        String nom = demande.nom() == null ? "" : demande.nom().strip();
        String email = demande.email() == null ? "" : demande.email().strip().toLowerCase(Locale.ROOT);
        String telephone = demande.telephone() == null ? "" : demande.telephone().strip();
        if (prenom.isEmpty() || prenom.length() > 100 || nom.isEmpty() || nom.length() > 100) {
            return erreur(HttpStatus.BAD_REQUEST, "Indique un prénom et un nom de 100 caractères maximum.");
        }
        if (email.length() > 254 || !InscriptionController.EMAIL.matcher(email).matches()) {
            return erreur(HttpStatus.BAD_REQUEST, "Indique une adresse e-mail valide.");
        }
        if (!InscriptionController.telephoneValide(telephone)) {
            return erreur(HttpStatus.BAD_REQUEST, "Indique un numéro de téléphone valide.");
        }
        if (!email.equals(profil.email())) {
            String motDePasse = demande.motDePasseActuel();
            String hachage = jdbc.queryForObject("SELECT mot_de_passe_hache FROM utilisateurs WHERE id = ?",
                    String.class, profil.id());
            if (motDePasse == null || motDePasse.getBytes(StandardCharsets.UTF_8).length > 72
                    || !motsDePasse.matches(motDePasse, hachage)) {
                return erreur(HttpStatus.BAD_REQUEST, "Saisis ton mot de passe actuel pour modifier ton adresse e-mail.");
            }
        }
        try {
            int lignes = jdbc.update("""
                    UPDATE utilisateurs SET prenom = ?, nom = ?, email = ?, telephone = NULLIF(?, '')
                    WHERE id = ? AND type_compte = 'CLIENT' AND email = ?
                    """, prenom, nom, email, telephone, profil.id(), profil.email());
            if (lignes == 0) {
                return erreur(HttpStatus.CONFLICT, "Ton profil a changé. Reconnecte-toi et réessaie.");
            }
        } catch (DuplicateKeyException erreur) {
            return erreur(HttpStatus.CONFLICT, "Un compte utilise déjà cette adresse e-mail.");
        }
        Profil misAJour = new Profil(profil.id(), prenom, nom, email, profil.typeCompte(),
                telephone.isEmpty() ? null : telephone);
        session.setAttribute("profil", misAJour);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(misAJour.reponse());
    }

    private ResponseEntity<Map<String, Object>> erreur(HttpStatus statut, String message) {
        return ResponseEntity.status(statut).body(Map.of("message", message));
    }

    @GetMapping("/auth/session")
    public ResponseEntity<Map<String, Object>> lireSession(HttpServletRequest requete) {
        HttpSession session = requete.getSession(false);
        if (session != null && session.getAttribute("profil") instanceof Profil profil) {
            return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(profil.reponse());
        }
        return ResponseEntity.status(HttpStatus.UNAUTHORIZED).cacheControl(CacheControl.noStore()).build();
    } 

    @PostMapping(path = "/auth/logout", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Void> deconnecter(HttpServletRequest requete) {
        HttpSession session = requete.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        return ResponseEntity.noContent().build();
    }

    public record DemandeConnexion(String email, String motDePasse) {
    }

    public record DemandeProfil(String prenom, String nom, String email, String telephone, String motDePasseActuel) {
    }

    private record Compte(long id, String prenom, String nom, String email,
                          String typeCompte, String motDePasseHache, String telephone) {
    }

    private record Profil(long id, String prenom, String nom, String email, String typeCompte, String telephone) {
        Map<String, Object> reponse() {
            var resultat = new LinkedHashMap<String, Object>(Map.of(
                    "id", id, "prenom", prenom, "nom", nom, "email", email, "type_compte", typeCompte));
            resultat.put("telephone", telephone);
            return resultat;
        }
    }
}
