package com.example.demo;

import com.example.demo.assistant.grpc.AssistantServiceGrpc;
import com.example.demo.assistant.grpc.DemandeDiscussion;
import com.example.demo.assistant.grpc.HistoriqueMessage;
import com.example.demo.assistant.grpc.ConcertAssistant;
import io.grpc.Status;
import io.grpc.ManagedChannel;
import io.grpc.ManagedChannelBuilder;
import jakarta.annotation.PreDestroy;
import java.util.List;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class AssistantGrpcClient {
    public static final String VERSION_ASSISTANT = "catalogue-db-v4";
    public static final String VERSION_API = "catalogue-billets-v5";
    private final ManagedChannel canal;
    private final AssistantServiceGrpc.AssistantServiceBlockingStub assistant;
    private final long delaiSecondes;

    public AssistantGrpcClient(
            @Value("${assistant.grpc.host:127.0.0.1}") String hote,
            @Value("${assistant.grpc.port:50051}") int port,
            @Value("${assistant.grpc.timeout-seconds:210}") long delaiSecondes) {
        if (hote == null || hote.isBlank() || port < 1 || port > 65535 || delaiSecondes < 1) {
            throw new IllegalArgumentException("Configuration gRPC de l'assistant invalide.");
        }
        // Le service Python écoute en clair sur la machine locale.
        this.canal = ManagedChannelBuilder.forAddress(hote, port).usePlaintext().build();
        this.assistant = AssistantServiceGrpc.newBlockingStub(canal);
        this.delaiSecondes = delaiSecondes;
    }

    public Reponse discuter(String question) {
        return discuter(question, List.of());
    }

    public Reponse discuter(String question, List<Tour> historique) {
        return discuter(question, historique, null);
    }

    public Reponse discuter(String question, List<Tour> historique, List<ConcertAssistant> catalogue) {
        String texte = question == null ? "" : question.strip();
        if (texte.isEmpty() || texte.codePointCount(0, texte.length()) > 2000) {
            throw new IllegalArgumentException(
                    "La question doit contenir entre 1 et 2000 caractères.");
        }

        var demande = DemandeDiscussion.newBuilder().setQuestion(texte);
        if (historique != null) {
            if (historique.size() > 8) throw new IllegalArgumentException("Historique trop long.");
            for (Tour tour : historique) {
                if (tour == null || !("user".equals(tour.role()) || "assistant".equals(tour.role()))
                        || tour.contenu() == null || tour.contenu().length() > 2000) {
                    throw new IllegalArgumentException("Historique invalide.");
                }
                demande.addHistorique(HistoriqueMessage.newBuilder()
                        .setRole(tour.role()).setContenu(tour.contenu()));
            }
        }
        var resultat = assistant.withDeadlineAfter(delaiSecondes, TimeUnit.SECONDS)
                .discuter((catalogue == null ? demande : demande.addAllCatalogue(catalogue)
                        .setCatalogueFourni(true).setInstantRecherche(java.time.Instant.now().toString())).build());
        if (!VERSION_ASSISTANT.equals(resultat.getVersion())) {
            throw Status.FAILED_PRECONDITION.withDescription("Version du serveur Python obsolète").asRuntimeException();
        }

        // Objets simples prêts à être renvoyés en JSON par le futur contrôleur HTTP.
        return new Reponse(resultat.getReponse(), resultat.getSourcesList().stream()
                .map(source -> new Source(source.getDocument(), source.getPassage()))
                .toList(), resultat.getConcertsList().stream()
                .map(concert -> new CarteConcert(concert.getId(), concert.getTitre(), concert.getArtiste(),
                        concert.getLieu(), concert.getDateConcert(), concert.getPrix(),
                        concert.getStockDisponible(), concert.getAPhoto(), concert.getGenre()))
                .toList(), VERSION_API, List.of(), false, false);
    }

    @PreDestroy
    public void fermer() {
        canal.shutdown();
        try {
            if (!canal.awaitTermination(5, TimeUnit.SECONDS)) {
                canal.shutdownNow();
            }
        } catch (InterruptedException exception) {
            canal.shutdownNow();
            Thread.currentThread().interrupt();
        }
    }

    public record Reponse(String reponse, List<Source> sources, List<CarteConcert> concerts, String versionAssistant,
                          List<BilletPersonnel> billets, boolean prive, boolean connexionRequise) {}
    public record BilletPersonnel(String reference, long concertId, String concert, String lieu, String date,
                                  String zone, String prix, String statut, String remboursement,
                                  boolean telechargeable, boolean concertAccessible, boolean aPhoto) {}
    public record CarteConcert(long id, String titre, String artiste, String lieu, String dateConcert,
                               String prix, int stockDisponible, boolean aPhoto, String genre) {}

    public record Source(String document, int passage) {}
    public record Tour(String role, String contenu) {}
}
