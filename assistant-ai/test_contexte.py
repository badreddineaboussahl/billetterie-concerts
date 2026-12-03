import importlib.util
import io
import json
from pathlib import Path
import sys
import types
import unittest
from datetime import datetime
from unittest.mock import patch
from urllib.error import URLError
from catalogue_direct import FUSEAU, repondre_catalogue
from recherche_hybride import classer, sections_guide


class ContexteTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        rag = types.ModuleType("rag")
        rag.rechercher = lambda question: []
        spec = importlib.util.spec_from_file_location("generation_contexte_test", Path(__file__).with_name("generation.py"))
        cls.generation = importlib.util.module_from_spec(spec)
        with patch.dict(sys.modules, {"rag": rag}):
            spec.loader.exec_module(cls.generation)

    def historique_concerts(self):
        return [{"role": "user", "contenu": "concerts de rap le weekend prochain à Rabat moins de 200 MAD"},
                {"role": "assistant", "contenu": "Aucun concert ce weekend."}]

    def concert(self):
        return {"id": 6, "titre": "DRAGANOV RAP CULTURE LIVE", "artiste": "DRAGANOV", "genre": "rap-hip-hop",
                "lieu": "Casablanca", "date_concert": "2027-01-09T19:30:00Z", "prix_billet": 150, "stock_disponible": 1070}

    def test_date_artiste_explicitement_nomme_ne_conserve_pas_le_weekend(self):
        resultat = repondre_catalogue("quand le concert du DRAGANOV ?", self.historique_concerts(),
                    maintenant=datetime(2026, 11, 22, 12, tzinfo=FUSEAU), charger=lambda: [self.concert()])
        self.assertEqual([6], [c["id"] for c in resultat["concerts"]])
        self.assertIn("09/01/2027", resultat["reponse"])

    def test_periode_explicitement_redemandee_est_respectee(self):
        resultat = repondre_catalogue("quand le concert du DRAGANOV ce weekend ?", self.historique_concerts(),
                    maintenant=datetime(2026, 11, 22, 12, tzinfo=FUSEAU), charger=lambda: [self.concert()])
        self.assertEqual([], resultat["concerts"])

    def test_telechargement_n_est_pas_recherche_avec_les_anciens_concerts(self):
        recherche, historique = self.generation.contexte_guide("comment telecharger billet ?", self.historique_concerts())
        self.assertNotIn("weekend", recherche)
        self.assertNotIn("Rabat", recherche)
        self.assertIn("PDF", recherche)
        self.assertEqual([], historique)

    def test_relance_courte_conserve_uniquement_la_procedure_courante(self):
        histoire = self.historique_concerts() + [
            {"role": "user", "contenu": "Comment télécharger mon billet PDF ?"},
            {"role": "assistant", "contenu": "Depuis Mes billets."}]
        recherche, historique = self.generation.contexte_guide("et ensuite ?", histoire)
        self.assertIn("télécharger", recherche)
        self.assertNotIn("weekend", recherche)
        self.assertEqual(2, len(historique))

    def test_prompt_rag_n_injecte_pas_l_ancien_sujet(self):
        extrait = {"texte": "Après un achat réussi, téléchargez les billets PDF depuis Mes billets.",
                   "source": "guide-tickvibe.txt", "passage": 3}
        appels = []
        def ollama(requete, timeout):
            appels.append(json.loads(requete.data))
            return io.BytesIO(json.dumps({"message": {"content": "Ouvre Mes billets pour télécharger ton PDF."}}).encode())
        with patch.object(self.generation, "rechercher", return_value=[extrait]), patch.object(self.generation, "urlopen", side_effect=ollama):
            resultat = self.generation.repondre("comment telecharger billet ?", self.historique_concerts(), catalogue=[])
        self.assertIn("Mes billets", resultat["reponse"])
        self.assertEqual(2, len(appels[0]["messages"]))
        self.assertNotIn("Rabat", appels[0]["messages"][1]["content"])

    def test_section_pdf_du_vrai_guide_passe_avant_le_contact(self):
        guide = Path(__file__).with_name("donnees").joinpath("guide-tickvibe.txt").read_text(encoding="utf-8-sig")
        contact = {"texte": "CONTACT Téléphone 0714758755 Adresse e-mail TickVibe@gmail.com", "distance": .1,
                   "source": "guide-tickvibe.txt", "passage": 6}
        resultat = classer("comment telecharger billet ?", [contact], sections_guide(guide))
        self.assertEqual("BILLETS ÉLECTRONIQUES", resultat[0]["section"])
        self.assertIn("Mes billets", resultat[0]["texte"])
        self.assertNotIn("0714758755", resultat[0]["texte"])

    def test_classement_reconnait_les_variantes_sans_accents(self):
        sections = sections_guide("BILLETS ÉLECTRONIQUES\nTéléchargez vos billets PDF depuis Mes billets.\nCONTACT\nAdresse e-mail.")
        for question in ("comment télécharger ticket pdf", "recuperer mon billet", "comment telechager billet"):
            self.assertEqual("BILLETS ÉLECTRONIQUES", classer(question, [], sections)[0]["section"])

    def test_autres_procedures_utilisent_la_section_du_sujet_actuel(self):
        guide = Path(__file__).with_name("donnees").joinpath("guide-tickvibe.txt").read_text(encoding="utf-8-sig")
        sections = sections_guide(guide)
        for question, section in (
            ("comment payer mes billets ?", "PAIEMENT"),
            ("ou trouver mes notifications ?", "NOTIFICATIONS"),
            ("comment demander un remboursement ?", "REMBOURSEMENT"),
            ("comment ajouter un concert aux favoris ?", "FAVORIS"),
            ("comment modifier mon compte ?", "COMPTE CLIENT"),
        ):
            self.assertEqual(section, classer(question, [], sections)[0]["section"])

    def passage_pdf(self):
        return {"texte": "BILLETS ÉLECTRONIQUES\nAprès un achat réussi, téléchargez le PDF depuis Mes billets.",
                "corps": "Après un achat réussi, téléchargez le PDF depuis Mes billets.", "section": "BILLETS ÉLECTRONIQUES",
                "pertinence_lexicale": 1, "source": "guide-tickvibe.txt", "passage": 0}

    def test_une_panne_du_modele_n_efface_pas_une_information_presente(self):
        with patch.object(self.generation, "rechercher", return_value=[self.passage_pdf()]), \
             patch.object(self.generation, "urlopen", side_effect=URLError("modèle indisponible")):
            resultat = self.generation.repondre("comment telecharger billet ?", self.historique_concerts(), catalogue=[])
        self.assertIn("Mes billets", resultat["reponse"])
        self.assertEqual("guide-tickvibe.txt", resultat["sources"][0]["document"])

    def test_une_negation_du_modele_est_corrigee_par_le_passage_verifie(self):
        def ollama(*args, **kwargs):
            return io.BytesIO(json.dumps({"message": {"content": "Cette information n’est pas disponible dans le guide TickVibe."}}).encode())
        with patch.object(self.generation, "rechercher", return_value=[self.passage_pdf()]), \
             patch.object(self.generation, "urlopen", side_effect=ollama):
            resultat = self.generation.repondre("comment telecharger billet ?", catalogue=[])
        self.assertIn("Mes billets", resultat["reponse"])
        self.assertNotIn("pas disponible", resultat["reponse"])

    def test_remboursement_est_explique_directement_avec_tu(self):
        guide = Path(__file__).with_name("donnees").joinpath("guide-tickvibe.txt").read_text(encoding="utf-8-sig")
        passages = classer("remboursement ?", [], sections_guide(guide))
        def ollama(*args, **kwargs):
            return io.BytesIO(json.dumps({"message": {"content": "Le client remplit un formulaire. L’administrateur examine la demande."}}).encode())
        with patch.object(self.generation, "rechercher", return_value=passages), \
             patch.object(self.generation, "urlopen", side_effect=ollama):
            resultat = self.generation.repondre("remboursement ?", catalogue=[])
        self.assertTrue(resultat["reponse"].startswith("Tu dois"))
        self.assertIn("Mes billets", resultat["reponse"])
        self.assertNotIn("client", resultat["reponse"].lower())
        self.assertNotIn("administrateur", resultat["reponse"].lower())


if __name__ == "__main__":
    unittest.main()
