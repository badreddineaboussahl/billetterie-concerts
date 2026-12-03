import unittest
from datetime import datetime
from catalogue_direct import FUSEAU, repondre_catalogue


class RechercheConcertsTests(unittest.TestCase):
    def setUp(self):
        self.maintenant = datetime(2026, 12, 4, 12, tzinfo=FUSEAU)
        self.concerts = [
            dict(id=3, titre="ELGRANDETOTO LIVE SHOW – RABAT", artiste="ElGrandeToto", genre="rap-hip-hop", lieu="Théâtre Rabat", date_concert="2026-12-19T20:00:00Z", prix_billet=250, stock_disponible=12, a_photo=True),
            dict(id=2, titre="BO9AL SHOW – Marrakech", artiste="Bo9al", genre="rap-hip-hop", lieu="Marrakech", date_concert="2026-12-23T20:00:00Z", prix_billet=150, stock_disponible=0, a_photo=True),
            dict(id=7, titre="INKONNU – CASA", artiste="Inkonnu", genre="rap-hip-hop", lieu="Megarama Casablanca", date_concert="2027-01-15T20:00:00Z", prix_billet=150, stock_disponible=20, a_photo=False),
            dict(id=5, titre="Soirée Chaabi", artiste="Groupe Chaabi", genre="chaabi", lieu="Rabat", date_concert="2026-12-15T20:00:00Z", prix_billet=100, stock_disponible=10, a_photo=False),
            dict(id=9, titre="Toto à Casa", artiste="ElGrandeToto", genre="rap-hip-hop", lieu="Casablanca", date_concert="2027-01-09T20:00:00Z", prix_billet=300, stock_disponible=5, a_photo=False),
        ]

    def reponse(self, question, historique=None, **options):
        return repondre_catalogue(question, historique, maintenant=self.maintenant, charger=lambda: self.concerts, **options)

    def ids(self, resultat):
        return [carte["id"] for carte in resultat["concerts"]]

    def test_rap_ce_mois_exclut_les_autres_genres_et_mois(self):
        resultat = self.reponse("il ya des concert du rap ce mois ?")
        self.assertEqual([3, 2], self.ids(resultat))
        self.assertIn("decembre 2026", resultat["reponse"])

    def test_toto_est_resolu_depuis_l_artiste_reel(self):
        resultat = self.reponse("toto a un concert ?")
        self.assertEqual([3, 9], self.ids(resultat))
        self.assertEqual("ElGrandeToto", resultat["concerts"][0]["artiste"])

    def test_quand_conserve_l_artiste(self):
        histoire = [{"role": "user", "contenu": "toto a un concert ?"}]
        self.assertEqual([3, 9], self.ids(self.reponse("quand ?", histoire)))

    def test_lesquels_conserve_genre_et_mois(self):
        histoire = [{"role": "user", "contenu": "concerts de rap ce mois ?"},
                    {"role": "assistant", "contenu": "Voici des résultats."}]
        self.assertEqual([3, 2], self.ids(self.reponse("quels sont ces concerts ?", histoire)))

    def test_mois_prochain_remplace_la_periode_et_conserve_le_rap(self):
        histoire = [{"role": "user", "contenu": "concerts de rap ce mois ?"}]
        self.assertEqual([9, 7], self.ids(self.reponse("Et le mois prochain ?", histoire)))

    def test_casa_est_casablanca(self):
        self.assertEqual([9, 7], self.ids(self.reponse("concerts à casa en janvier 2027")))

    def test_budget_et_disponibilite(self):
        self.assertEqual([], self.ids(self.reponse("concerts de rap disponibles ce mois moins de 200 MAD")))
        self.assertEqual([5], self.ids(self.reponse("concerts à rabat ce mois moins de 200 MAD")))

    def test_date_complete(self):
        self.assertEqual([3], self.ids(self.reponse("concerts le 19 décembre 2026")))
        self.assertEqual([3], self.ids(self.reponse("concerts le 19/12/2026")))

    def test_date_invalide_demande_precision(self):
        resultat = self.reponse("concerts le 31 février 2027")
        self.assertEqual([], resultat["concerts"])
        self.assertIn("préciser", resultat["reponse"])

    def test_artiste_inconnu_ne_retourne_pas_tous_les_concerts(self):
        self.assertEqual([], self.ids(self.reponse("concert de PersonneImaginaire")))

    def test_sujet_artiste_inconnu_ne_confirme_pas_d_autres_concerts(self):
        self.assertEqual([], self.ids(self.reponse("Stromae a un concert ?")))

    def test_aide_achat_reste_dans_le_guide(self):
        self.assertIsNone(self.reponse("Comment acheter un billet ?"))

    def test_carte_porte_uniquement_des_donnees_reelles(self):
        carte = self.reponse("toto ce mois")["concerts"][0]
        self.assertEqual(3, carte["id"])
        self.assertEqual("250", carte["prix"])
        self.assertEqual(12, carte["stock_disponible"])
        self.assertTrue(carte["a_photo"])
        self.assertEqual("2026-12-19", carte["date_concert"][:10])

    def test_comprehension_locale_est_utilisee_pour_une_formulation_libre(self):
        appels = []
        def analyser(*args):
            appels.append(args[0])
            return {"action": "catalogue", "genre": "rap-hip-hop", "periode": "ce_mois"}
        self.assertEqual([3, 2], self.ids(self.reponse("Tu proposes quoi comme musique en ce moment ?", analyser=analyser)))
        self.assertEqual(1, len(appels))

    def test_plan_ne_peut_pas_inventer_un_artiste(self):
        resultat = self.reponse("Une suggestion musicale ?", analyser=lambda *args: {
            "action": "catalogue", "artiste": "Artiste inventé", "periode": "avenir"})
        self.assertEqual([], self.ids(resultat))

    def test_nouvelle_recherche_change_le_genre(self):
        histoire = [{"role": "user", "contenu": "concerts de rap ce mois"}]
        self.assertEqual([5], self.ids(self.reponse("Des concerts de chaabi ce mois ?", histoire)))

    def test_capitale_est_rabat_y_compris_dans_le_plan_du_modele(self):
        self.assertEqual([5, 3], self.ids(self.reponse("concerts dans la capitale ce mois")))
        self.assertEqual([5, 3], self.ids(self.reponse("Une suggestion musicale ?", analyser=lambda *args: {
            "action": "catalogue", "ville": "Capitale", "periode": "ce_mois"})))


if __name__ == "__main__":
    unittest.main()
