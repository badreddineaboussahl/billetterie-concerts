import unittest
from datetime import datetime
from urllib.error import URLError
from catalogue_direct import FUSEAU, repondre_catalogue


class CatalogueDirectTests(unittest.TestCase):
    def setUp(self):
        self.maintenant = datetime(2026, 11, 20, 12, tzinfo=FUSEAU)
        self.concerts = [
            {"id": 1, "titre": "Jazz à Rabat", "lieu": "Théâtre Rabat", "date_concert": "2026-11-21T20:00:00+01:00", "stock_disponible": 4, "prix_billet": 150},
            {"id": 2, "titre": "Rap à Casa", "lieu": "Casablanca", "date_concert": "2026-11-22T20:00:00+01:00", "stock_disponible": 0, "prix_billet": 200},
            {"id": 3, "titre": "Autre semaine", "lieu": "Rabat", "date_concert": "2026-11-28T20:00:00+01:00", "stock_disponible": 8, "prix_billet": 300},
        ]

    def reponse(self, question, historique=None, maintenant=None):
        return repondre_catalogue(question, historique, maintenant or self.maintenant, lambda: self.concerts)

    def test_weekend_liste_les_concerts_reels_et_le_complet(self):
        texte = self.reponse("Il y a des concerts ce week-end ?")["reponse"]
        self.assertIn("Jazz à Rabat", texte)
        self.assertIn("Rap à Casa", texte)
        self.assertIn("complet", texte)
        self.assertNotIn("Autre semaine", texte)

    def test_concerts_de_ce_weekend_ne_prend_pas_la_periode_pour_un_artiste(self):
        resultat = self.reponse("donner moi les concerts de ce weekend!")
        self.assertEqual([1, 2], [c["id"] for c in resultat["concerts"]])
        self.assertNotIn("(ce weekend)", resultat["reponse"])

    def test_relance_garde_la_periode_sur_plusieurs_tours(self):
        histoire = [{"role": "user", "contenu": "Il y a des concerts ce weekend ?"},
                    {"role": "assistant", "contenu": "Réponse précédente"},
                    {"role": "user", "contenu": "Quels sont ces concerts ?"}]
        texte = self.reponse("Et les prix ?", histoire)["reponse"]
        self.assertIn("150 MAD", texte)
        self.assertNotIn("Autre semaine", texte)

    def test_aucun_resultat_ne_doit_pas_inventer(self):
        self.concerts = []
        resultat = self.reponse("Il y a des concerts ce weekend ?")
        self.assertIn("aucun concert", resultat["reponse"])
        self.assertEqual(0, resultat["sources"][0]["passage"])

    def test_catalogue_indisponible_n_est_pas_catalogue_vide(self):
        def panne():
            raise URLError("indisponible")
        resultat = repondre_catalogue("Quels concerts ?", maintenant=self.maintenant, charger=panne)
        self.assertIn("ne peux donc pas confirmer", resultat["reponse"])
        self.assertEqual([], resultat["sources"])

    def test_guide_et_remboursement_restant_dans_le_rag(self):
        self.assertIsNone(self.reponse("Comment récupérer mon billet PDF ?"))
        self.assertIsNone(self.reponse("Comment rembourser un concert ?"))

    def test_ville_et_disponibilites(self):
        resultat = self.reponse("Concerts disponibles ce weekend à Casablanca ?")
        self.assertIn("aucun concert", resultat["reponse"])
        self.assertNotIn("Jazz à Rabat", resultat["reponse"])

    def test_sans_cache_les_stocks_sont_relus(self):
        self.assertIn("4 place(s)", self.reponse("Concerts disponibles ce weekend ?")["reponse"])
        self.concerts[0]["stock_disponible"] = 0
        self.assertIn("aucun concert", self.reponse("Concerts disponibles ce weekend ?")["reponse"])

    def test_dimanche_exclut_un_concert_deja_passe(self):
        dimanche = datetime(2026, 11, 22, 12, tzinfo=FUSEAU)
        resultat = self.reponse("Concerts ce weekend ?", maintenant=dimanche)
        self.assertNotIn("Jazz à Rabat", resultat["reponse"])
        self.assertIn("Rap à Casa", resultat["reponse"])


if __name__ == "__main__":
    unittest.main()
