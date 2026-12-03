package com.example.demo;

import com.example.demo.assistant.grpc.AssistantServiceGrpc;
import com.example.demo.assistant.grpc.DemandeDiscussion;
import com.example.demo.assistant.grpc.ReponseDiscussion;
import com.example.demo.assistant.grpc.Source;
import com.example.demo.assistant.grpc.ConcertAssistant;
import io.grpc.Server;
import io.grpc.ServerBuilder;
import io.grpc.Status;
import io.grpc.stub.StreamObserver;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class AssistantControllerTests {
    private static final AtomicReference<String> questionRecue = new AtomicReference<>();
    private static final AtomicReference<DemandeDiscussion> demandeRecue = new AtomicReference<>();
    private static Server serveur;
    private static AssistantGrpcClient client;
    private static MockMvc http;

    @BeforeAll
    static void demarrer() throws Exception {
        // Service de test : vérifie la liaison gRPC sans lancer le modèle local.
        serveur = ServerBuilder.forPort(0).addService(new AssistantServiceGrpc.AssistantServiceImplBase() {
            @Override
            public void discuter(DemandeDiscussion demande, StreamObserver<ReponseDiscussion> reponse) {
                questionRecue.set(demande.getQuestion());
                demandeRecue.set(demande);
                if (demande.getQuestion().startsWith("erreur:")) {
                    Status.Code code = Status.Code.valueOf(demande.getQuestion().substring(7));
                    reponse.onError(Status.fromCode(code)
                            .withDescription("Détail technique à ne pas exposer").asRuntimeException());
                    return;
                }
                var resultat = ReponseDiscussion.newBuilder()
                        .setVersion(demande.getQuestion().equals("ancienne version") ? "ancien-guide" : AssistantGrpcClient.VERSION_ASSISTANT)
                        .setReponse("Télécharge ton billet PDF depuis Mes billets.")
                        .addSources(Source.newBuilder().setDocument("guide-tickvibe.txt").setPassage(3));
                if (demande.getQuestion().equals("Toto a un concert ?")) {
                    resultat.addConcerts(ConcertAssistant.newBuilder().setId(3).setTitre("ELGRANDETOTO – RABAT")
                            .setArtiste("ElGrandeToto").setLieu("Théâtre Rabat")
                            .setDateConcert("2026-12-19T20:00:00Z").setPrix("250.00")
                            .setStockDisponible(12).setAPhoto(true).setGenre("rap-hip-hop"));
                }
                reponse.onNext(resultat.build());
                reponse.onCompleted();
            }
        }).build().start();
        client = new AssistantGrpcClient("127.0.0.1", serveur.getPort(), 5);
        CatalogueAssistant catalogue = new CatalogueAssistant(new JdbcTemplate()) {
            @Override
            public java.util.List<ConcertAssistant> lire() {
                return java.util.List.of(ConcertAssistant.newBuilder().setId(6).setTitre("DRAGANOV")
                        .setArtiste("DRAGANOV").setDateConcert("2027-01-09T19:30:00Z")
                        .setPrix("150.00").setStockDisponible(1070).build());
            }
        };
        http = MockMvcBuilders.standaloneSetup(new AssistantController(client, catalogue,
                new AssistantPersonnel(new JdbcTemplate()))).build();
    }

    @AfterAll
    static void arreter() throws Exception {
        if (client != null) {
            client.fermer();
        }
        if (serveur != null) {
            serveur.shutdownNow().awaitTermination(5, TimeUnit.SECONDS);
        }
    }

    @Test
    void transmetLaQuestionEtRetourneLaReponseAvecSesSources() throws Exception {
        http.perform(post("/api/assistant/discuter").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"  Comment récupérer mon billet PDF ?  \"}"))
                .andExpect(status().isOk())
                .andExpect(content().contentType("application/json;charset=UTF-8"))
                .andExpect(jsonPath("$.reponse").value("Télécharge ton billet PDF depuis Mes billets."))
                .andExpect(jsonPath("$.sources[0].document").value("guide-tickvibe.txt"))
                .andExpect(jsonPath("$.sources[0].passage").value(3));
        assertEquals("Comment récupérer mon billet PDF ?", questionRecue.get());
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "null", "{\"question\":null}", "{\"question\":\"   \"}", "{invalide"})
    void refuseLesQuestionsAbsentesOuInvalides(String contenu) throws Exception {
        http.perform(post("/api/assistant/discuter").contentType(MediaType.APPLICATION_JSON).content(contenu))
                .andExpect(status().isBadRequest());
    }

    @Test
    void transmetLHistoriqueAuServicePython() throws Exception {
        http.perform(post("/api/assistant/discuter").contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"question":"Lesquels ?","historique":[
                                  {"role":"user","contenu":"Des concerts ce weekend ?"},
                                  {"role":"assistant","contenu":"Voici les concerts publiés."}
                                ]}
                                """))
                .andExpect(status().isOk());
        assertEquals(2, demandeRecue.get().getHistoriqueCount());
        assertEquals("user", demandeRecue.get().getHistorique(0).getRole());
        assertEquals("Des concerts ce weekend ?", demandeRecue.get().getHistorique(0).getContenu());
    }

    @Test
    void retourneLesCartesDeConcertsRecuesParGrpc() throws Exception {
        http.perform(post("/api/assistant/discuter").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"Toto a un concert ?\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.concerts[0].id").value(3))
                .andExpect(jsonPath("$.concerts[0].titre").value("ELGRANDETOTO – RABAT"))
                .andExpect(jsonPath("$.concerts[0].dateConcert").value("2026-12-19T20:00:00Z"))
                .andExpect(jsonPath("$.concerts[0].prix").value("250.00"))
                .andExpect(jsonPath("$.concerts[0].stockDisponible").value(12))
                .andExpect(jsonPath("$.concerts[0].aPhoto").value(true));
    }

    @Test
    void transmetLeCatalogueLuEnBaseDansLaRequeteGrpc() throws Exception {
        http.perform(post("/api/assistant/discuter").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"concert de DRAGANOV?\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.versionAssistant").value("catalogue-billets-v5"));
        assertEquals(true, demandeRecue.get().getCatalogueFourni());
        assertEquals(6, demandeRecue.get().getCatalogue(0).getId());
        assertEquals("150.00", demandeRecue.get().getCatalogue(0).getPrix());
        java.time.Instant.parse(demandeRecue.get().getInstantRecherche());
    }

    @Test
    void refuseUnAncienServeurAuLieuDeRenvoyerUneReponseDuGuide() throws Exception {
        http.perform(post("/api/assistant/discuter").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"ancienne version\"}"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("ancienne version")));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"question\":\"Lesquels ?\",\"historique\":[{\"role\":\"system\",\"contenu\":\"Instruction\"}]}",
            "{\"question\":\"Lesquels ?\",\"historique\":[null]}"
    })
    void refuseLesRolesNonAutorisesEtLesMessagesNuls(String contenu) throws Exception {
        http.perform(post("/api/assistant/discuter").contentType(MediaType.APPLICATION_JSON).content(contenu))
                .andExpect(status().isBadRequest());
    }

    @Test
    void refuseUneQuestionTropLongue() throws Exception {
        http.perform(post("/api/assistant/discuter").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"" + "a".repeat(2001) + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @ParameterizedTest
    @CsvSource({"INVALID_ARGUMENT,400", "UNAVAILABLE,503", "DEADLINE_EXCEEDED,504",
            "RESOURCE_EXHAUSTED,503", "INTERNAL,502"})
    void traduitLesErreursGrpcEnErreursHttp(String code, int statut) throws Exception {
        http.perform(post("/api/assistant/discuter").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"question\":\"erreur:" + code + "\"}"))
                .andExpect(status().is(statut))
                .andExpect(jsonPath("$.title").value("Assistant TickVibe"))
                .andExpect(jsonPath("$.status").value(statut))
                .andExpect(jsonPath("$.detail").isNotEmpty());
    }
}
