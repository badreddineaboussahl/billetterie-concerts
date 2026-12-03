package com.example.demo;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.CacheControl;
import io.grpc.StatusRuntimeException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/assistant")
public class AssistantController {
    private final AssistantGrpcClient assistant;
    private final CatalogueAssistant catalogue;
    private final AssistantPersonnel personnel;

    public AssistantController(AssistantGrpcClient assistant, CatalogueAssistant catalogue, AssistantPersonnel personnel) {
        this.assistant = assistant;
        this.catalogue = catalogue;
        this.personnel = personnel;
    }

    @PostMapping(value = "/discuter", produces = "application/json;charset=UTF-8")
    public ResponseEntity<AssistantGrpcClient.Reponse> discuter(@RequestBody Demande demande, HttpServletRequest requete) {
        if (demande == null || demande.question() == null || demande.question().isBlank()
                || demande.question().codePointCount(0, demande.question().length()) > 2000
                || (demande.historique() != null && (demande.historique().size() > 8 || demande.historique().stream().anyMatch(
                    t -> t == null || !("user".equals(t.role()) || "assistant".equals(t.role()))
                            || t.contenu() == null || t.contenu().length() > 2000)))) {
            throw new IllegalArgumentException("Question ou historique invalide");
        }
        var reponse = personnel.repondre(demande.question(), demande.historique(), requete);
        if (reponse == null) {
            reponse = assistant.discuter(demande.question(), demande.historique(), catalogue.lire());
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(reponse);
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<ProblemDetail> questionInvalide() {
        return erreur(HttpStatus.BAD_REQUEST,
                "La question doit contenir entre 1 et 2000 caractères.");
    }

    @ExceptionHandler(StatusRuntimeException.class)
    public ResponseEntity<ProblemDetail> erreurAssistant(StatusRuntimeException exception) {
        return switch (exception.getStatus().getCode()) {
            case INVALID_ARGUMENT -> questionInvalide();
            case FAILED_PRECONDITION -> erreur(HttpStatus.SERVICE_UNAVAILABLE,
                    "Le serveur Python actif utilise une ancienne version de l'assistant. Arrête l'ancien server.py avec Ctrl+C, puis relance-le depuis le dossier assistant-ai.");
            case UNAVAILABLE -> erreur(HttpStatus.SERVICE_UNAVAILABLE,
                    "L'assistant local est indisponible. Vérifie que le serveur Python et Ollama sont démarrés.");
            case DEADLINE_EXCEEDED -> erreur(HttpStatus.GATEWAY_TIMEOUT,
                    "L'assistant met trop de temps à répondre. Réessaie dans quelques instants.");
            case RESOURCE_EXHAUSTED -> erreur(HttpStatus.SERVICE_UNAVAILABLE,
                    "L'assistant est occupé. Réessaie dans quelques instants.");
            default -> erreur(HttpStatus.BAD_GATEWAY,
                    "L'assistant n'a pas pu générer la réponse. Réessaie dans quelques instants.");
        };
    }

    private static ResponseEntity<ProblemDetail> erreur(HttpStatus statut, String message) {
        ProblemDetail probleme = ProblemDetail.forStatusAndDetail(statut, message);
        probleme.setTitle("Assistant TickVibe");
        return ResponseEntity.status(statut).cacheControl(CacheControl.noStore()).body(probleme);
    }

    public record Demande(String question, java.util.List<AssistantGrpcClient.Tour> historique) {}
}
