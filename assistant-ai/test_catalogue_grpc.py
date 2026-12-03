"""La requête gRPC transporte les données en base, y compris un catalogue vide."""
import importlib.util
from pathlib import Path
import sys
import types
import unittest
from unittest.mock import patch
import assistant_pb2


def charger_module(nom, fichier):
    spec = importlib.util.spec_from_file_location(nom, Path(__file__).with_name(fichier))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class CatalogueGrpcTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Pas de modèle requis : les faits doivent venir de la requête gRPC.
        rag = types.ModuleType("rag")
        rag.rechercher = lambda question: []
        with patch.dict(sys.modules, {"rag": rag}):
            cls.generation = charger_module("generation_test", "generation.py")
        with patch.dict(sys.modules, {"generation": cls.generation}):
            cls.serveur = charger_module("serveur_test", "server.py")

    def demande(self):
        return assistant_pb2.DemandeDiscussion(question="concert de DRAGANOV?", catalogue_fourni=True,
            instant_recherche="2026-11-22T10:00:00Z", catalogue=[assistant_pb2.ConcertAssistant(
                id=6, titre="DRAGANOV RAP CULTURE LIVE -CASABLANCA", artiste="DRAGANOV", genre="rap-hip-hop",
                lieu="Complexe Culturel Mohammed VI – Casablanca", date_concert="2027-01-09T19:30:00Z",
                prix="150.00", stock_disponible=1070, a_photo=True)])

    def test_donnees_snapshot_et_cartes_sont_transmises_sans_http(self):
        with patch("catalogue_direct.charger_concerts", side_effect=AssertionError("Lecture HTTP interdite dans ce test")):
            resultat = self.serveur.AssistantService().Discuter(self.demande(), None)
        self.assertEqual("catalogue-db-v4", resultat.version)
        self.assertEqual(6, resultat.concerts[0].id)
        self.assertEqual("150.00", resultat.concerts[0].prix)
        self.assertEqual(1070, resultat.concerts[0].stock_disponible)
        self.assertIn("DRAGANOV", resultat.reponse)

    def test_catalogue_vide_reste_vide_sans_retour_au_guide_ou_a_http(self):
        demande = self.demande()
        del demande.catalogue[:]
        with patch("catalogue_direct.charger_concerts", side_effect=AssertionError("Lecture HTTP interdite")):
            resultat = self.serveur.AssistantService().Discuter(demande, None)
        self.assertEqual(0, len(resultat.concerts))
        self.assertIn("aucun concert", resultat.reponse)

    def test_instant_du_backend_determine_le_mois_recherche(self):
        demande = self.demande()
        demande.question = "concerts de rap ce mois"
        resultat = self.serveur.AssistantService().Discuter(demande, None)
        self.assertEqual(0, len(resultat.concerts))
        self.assertIn("novembre 2026", resultat.reponse)


if __name__ == "__main__":
    unittest.main()
