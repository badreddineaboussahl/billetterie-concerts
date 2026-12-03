import logging
import argparse
import importlib
import sys
import os
from pathlib import Path
from concurrent import futures
from urllib.error import URLError

import grpc

import assistant_pb2
import assistant_pb2_grpc
from generation import repondre

VERSION_ASSISTANT = "catalogue-db-v4"


class AssistantService(assistant_pb2_grpc.AssistantServiceServicer):

    def __init__(self, rechargement=False):
        self.rechargement = rechargement
        self.fichiers = [Path(__file__).with_name(nom) for nom in
                         ("catalogue_direct.py", "comprehension.py", "generation.py")]
        self.modifications = [f.stat().st_mtime_ns for f in self.fichiers]

    def recharger_si_modifie(self):
        if not self.rechargement:
            return
        modifications = [f.stat().st_mtime_ns for f in self.fichiers]
        if modifications != self.modifications:
            global repondre
            importlib.invalidate_caches()
            for nom in ("catalogue_direct", "comprehension", "generation"):
                importlib.reload(sys.modules[nom])
            repondre = sys.modules["generation"].repondre
            self.modifications = modifications
            logging.info("Corrections de l'assistant rechargées")

    def Discuter(self, request, context):
        question = request.question.strip()

        if not question or len(question) > 2000:
            context.abort(
                grpc.StatusCode.INVALID_ARGUMENT,
                "La question doit contenir entre 1 et 2000 caractères.",
            )

        if len(request.historique) > 8 or any(
            message.role not in ("user", "assistant") or len(message.contenu) > 2000
            for message in request.historique
        ):
            context.abort(grpc.StatusCode.INVALID_ARGUMENT, "Historique invalide.")
        try:
            self.recharger_si_modifie()
            historique = [{"role": message.role, "contenu": message.contenu}
                          for message in request.historique]
            catalogue = None
            if request.catalogue_fourni:
                catalogue = [{"id": c.id, "titre": c.titre, "artiste": c.artiste, "genre": c.genre,
                              "lieu": c.lieu, "adresse": c.adresse, "date_concert": c.date_concert,
                              "prix_billet": c.prix, "stock_disponible": c.stock_disponible,
                              "a_photo": c.a_photo} for c in request.catalogue]
            resultat = repondre(question, historique, catalogue=catalogue,
                               instant=request.instant_recherche or None)

            return assistant_pb2.ReponseDiscussion(
                reponse=resultat["reponse"],
                sources=[
                    assistant_pb2.Source(
                        document=source["document"],
                        passage=source["passage"],
                    )
                    for source in resultat["sources"]
                ],
                concerts=[assistant_pb2.ConcertAssistant(**concert)
                          for concert in resultat.get("concerts", [])],
                version=VERSION_ASSISTANT,
            )

        except (URLError, TimeoutError):
            context.abort(
                grpc.StatusCode.UNAVAILABLE,
                "Ollama est indisponible. Vérifie qu’il est démarré.",
            )

        except Exception:
            logging.exception("Erreur pendant la génération de la réponse")
            context.abort(
                grpc.StatusCode.INTERNAL,
                "Impossible de générer la réponse.",
            )


def demarrer(rechargement=False):
    # Une génération à la fois pour limiter la mémoire utilisée.
    serveur = grpc.server(
        futures.ThreadPoolExecutor(max_workers=1),
        options=(("grpc.so_reuseport", 0),),
    )

    assistant_pb2_grpc.add_AssistantServiceServicer_to_server(
        AssistantService(rechargement=rechargement),
        serveur,
    )

    adresse = os.getenv("GRPC_BIND", "127.0.0.1:50051")
    port = serveur.add_insecure_port(adresse)

    if port == 0:
        raise RuntimeError("Le port 50051 est indisponible.")

    serveur.start()
    print(f"Serveur gRPC TickVibe démarré sur {adresse}")
    print(f"Version : {VERSION_ASSISTANT} · catalogue transmis par Spring Boot depuis PostgreSQL")
    print(f"Fichier : {Path(__file__).resolve()}")
    if rechargement:
        print("Rechargement automatique actif pour les réponses et la recherche.")

    try:
        serveur.wait_for_termination()
    except KeyboardInterrupt:
        serveur.stop(grace=5).wait()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    options = argparse.ArgumentParser(description="Assistant local TickVibe")
    options.add_argument("--reload", action="store_true", help="Recharger les corrections entre deux questions")
    demarrer(rechargement=options.parse_args().reload)
