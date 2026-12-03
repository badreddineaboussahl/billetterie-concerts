package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/** Outil de lecture personnel : l'identité provient exclusivement de la session HTTP. */
@Service
public class AssistantPersonnel {
    private final JdbcTemplate jdbc;
    private static final Pattern PERSONNEL = Pattern.compile(
            "\\b(mes (billets|tickets|achats|commandes)|mon (billet|ticket)|billets que j ai|tickets que j ai|ce que j ai achete)\\b");

    public AssistantPersonnel(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    private static String normaliser(String valeur) {
        return Normalizer.normalize(valeur == null ? "" : valeur, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", " ").strip();
    }

    static boolean concerneBillets(String question, List<AssistantGrpcClient.Tour> historique) {
        String texte = normaliser(question);
        if (texte.matches(".*\\b(acheter|payer|paiement|remboursement|annuler|favoris)\\b.*")) return false;
        // « Comment récupérer mon billet ? » demande une procédure, pas la liste des achats.
        if (texte.startsWith("comment ") && PERSONNEL.matcher(texte).find()) return false;
        if (PERSONNEL.matcher(texte).find()) return true;
        if (texte.matches(".*\\b(j ai achete|j ai paye|j avais achete)\\b.*")
                && texte.matches(".*\\b(billets|tickets|concerts)\\b.*")) return true;
        if (texte.matches("^(et )?(lesquels|lesquelles|montre les|affiche les|telecharge les|telecharger|les pdf|et les pdf|je veux les pdf|comment les telecharger)( .*|)$")
                && historique != null) {
            for (int i = historique.size() - 1; i >= 0; i--) {
                var tour = historique.get(i);
                if (tour != null && "user".equals(tour.role())) {
                    return concerneBillets(tour.contenu(), null);
                }
            }
        }
        return false;
    }

    public AssistantGrpcClient.Reponse repondre(String question, List<AssistantGrpcClient.Tour> historique,
                                               HttpServletRequest requete) {
        if (!concerneBillets(question, historique)) return null;
        var session = requete.getSession(false);
        if (session == null || !(session.getAttribute("utilisateurId") instanceof Long)
                || !"CLIENT".equals(session.getAttribute("typeCompte"))) {
            return resultat("Connecte-toi avec le compte utilisé pour ton achat pour retrouver tes billets et télécharger leurs PDF.", List.of(), true);
        }
        long client = AchatController.exigerClient(requete);
        // Même requête et même filtre propriétaire que la page Mes billets.
        var billets = AchatController.lireBillets(jdbc, client).stream()
                .map(b -> new AssistantGrpcClient.BilletPersonnel(b.numero(), b.concertId(), b.concert(), b.lieu(),
                        b.date().toString(), b.zone(), b.prix().toPlainString(), b.statut(), b.remboursement(),
                        b.telechargeable(), b.concertAccessible(), b.aPhoto()))
                .toList();
        String texte = billets.isEmpty() ? "Tu n’as encore aucun billet sur ce compte. Tu peux choisir un concert dans le catalogue."
                : "Tu as " + billets.size() + (billets.size() == 1 ? " billet" : " billets")
                    + ". Voici tes achats. Pour récupérer un PDF, utilise le bouton du billet émis correspondant.";
        return resultat(texte, billets, false);
    }

    private static AssistantGrpcClient.Reponse resultat(String texte, List<AssistantGrpcClient.BilletPersonnel> billets,
                                                        boolean connexionRequise) {
        return new AssistantGrpcClient.Reponse(texte,
                connexionRequise ? List.of() : List.of(new AssistantGrpcClient.Source("Tes billets TickVibe · compte connecté", 0)),
                List.of(), AssistantGrpcClient.VERSION_API, billets, true, connexionRequise);
    }
}
