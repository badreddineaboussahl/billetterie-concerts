"""Classement lexical et sémantique, avec sections complètes du guide courant."""
import math
import re
import unicodedata

MOTS_VIDES = set("comment je tu il elle on nous vous mon ma mes ton ta tes son sa ses le la les un une des de du dans sur a au aux et ou en pour par que qui est sont ce cet cette ces peut peux faire puis apres avec depuis avant quand pourquoi quel quelle quels quelles moi me ne pas avoir ai fait trouver voir consulter obtenir acceder pouvoir besoin aide fonctionne fonctionner".split())


def mots(texte):
    texte = "".join(c for c in unicodedata.normalize("NFKD", texte.lower()) if not unicodedata.combining(c))
    resultat = set()
    for mot in re.findall(r"[a-z0-9]+", texte):
        if mot in MOTS_VIDES or len(mot) < 3:
            continue
        for prefixes, racine in (
            (("telech", "recuper"), "telecharg"), (("billet", "ticket"), "billet"),
            (("paie", "payer"), "paiement"), (("rembours",), "rembours"),
            (("achet", "achat"), "achat"), (("connect", "connexion"), "connect"),
            (("notifi",), "notif"), (("electron",), "electron"),
        ):
            if mot.startswith(prefixes):
                mot = racine
                break
        resultat.add(mot.rstrip("s"))
    return resultat


def sections_guide(texte, source="guide-tickvibe.txt"):
    sections = []
    titre, lignes = None, []
    for ligne in texte.splitlines() + ["FIN_DU_GUIDE"]:
        if ligne.strip() and ligne.strip().isupper():
            if titre and lignes:
                corps = " ".join(l.strip() for l in lignes if l.strip())
                if corps:
                    sections.append({"texte": titre + "\n" + corps, "corps": corps,
                                     "section": titre, "source": source, "passage": 0})
            titre, lignes = ligne.strip(), []
        else:
            lignes.append(ligne)
    return sections


def classer(question, passages, sections=(), limite=3):
    termes = mots(question)
    if not termes:
        return passages[:limite]
    candidats = [dict(p) for p in [*sections, *passages]]
    textes = [mots(p["texte"]) for p in candidats]
    poids = {mot: 1 + math.log((len(candidats) + 1) / (1 + sum(mot in texte for texte in textes))) for mot in termes}
    total = sum(poids.values())
    for candidat, contenu in zip(candidats, textes):
        lexical = sum(poids[m] for m in termes & contenu) / total
        candidat["pertinence_lexicale"] = lexical
        titre = mots(candidat.get("section", ""))
        themes = termes - {"billet", "concert", "information", "client", "guide"}
        poids_themes = sum(poids[m] for m in themes)
        bonus_titre = .6 * sum(poids[m] for m in themes & titre) / poids_themes if poids_themes else 0
        distance = candidat.get("distance")
        semantique = max(0, 1 - distance) if isinstance(distance, (int, float)) else 0
        candidat["_rang"] = lexical + bonus_titre + .15 * semantique
    complets = sorted((c for c in candidats if c.get("section") and c["pertinence_lexicale"] >= .55), key=lambda c: c["_rang"], reverse=True)
    if complets:
        meilleur = complets[0]["_rang"]
        selection = [c for c in complets if c["_rang"] >= meilleur * .85][:min(2, limite)]
    else:
        selection = sorted(candidats, key=lambda c: c["_rang"], reverse=True)[:limite]
    for passage in selection:
        passage.pop("_rang", None)
    return selection
