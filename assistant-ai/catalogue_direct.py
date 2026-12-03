"""Recherche dans le catalogue public. Le modèle interprète, les données décident."""
import json
import os
import re
import unicodedata
from datetime import date, datetime, time, timedelta
from urllib.error import URLError
from urllib.request import urlopen
from zoneinfo import ZoneInfo

FUSEAU = ZoneInfo("Africa/Casablanca")
SOURCE = [{"document": "Catalogue public TickVibe · données en direct", "passage": 0}]
GENRES = {"rap-hip-hop": ("rap", "hip hop", "hiphop"), "chaabi": ("chaabi", "chaabi"),
          "gnawa": ("gnawa", "gnaoua"), "electro-dj": ("electro", "electro dj", "dj")}
VILLES = {"casablanca": ("casablanca", "casa", "ville blanche"), "marrakech": ("marrakech", "marrakesh", "ville ocre"),
          "rabat": ("rabat", "capitale"),
          **{ville: (ville,) for ville in ("tanger", "fes", "agadir", "meknes", "oujda", "tetouan", "essaouira")}}
MOIS = ("janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre")


def normaliser(texte):
    texte = "".join(c for c in unicodedata.normalize("NFKD", str(texte).lower()) if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", " ", texte).strip()


def contient(texte, terme):
    return bool(re.search(r"\b" + re.escape(normaliser(terme)) + r"\b", texte))


def charger_concerts():
    base = os.environ.get("TICKVIBE_API_URL", "http://127.0.0.1:8080").rstrip("/")
    with urlopen(f"{base}/concerts", timeout=8) as reponse:
        resultat = json.load(reponse)
    if not isinstance(resultat, list):
        raise ValueError("Catalogue public invalide")
    return resultat


def date_concert(concert):
    valeur = concert.get("date_concert")
    if not isinstance(valeur, str):
        raise ValueError("Date de concert absente")
    resultat = datetime.fromisoformat(valeur.replace("Z", "+00:00"))
    return (resultat if resultat.tzinfo else resultat.replace(tzinfo=FUSEAU)).astimezone(FUSEAU)


def procedure(texte):
    return (any(mot in texte for mot in ("rembours", "favori", "telecharg", "paiement", "panier", "profil", "mot de passe", "billet pdf", "mes billets", "mes tickets", "mon compte"))
            or bool(re.search(r"\b(comment|probleme|erreur)\b", texte)
                    and re.search(r"\b(acheter|payer|annuler|connecter|inscrire|billet|ticket)\b", texte)))


def artiste_mentionne(texte, concerts):
    # Alias connus, mais seulement lorsqu'ils correspondent à un artiste réel.
    for concert in concerts:
        artiste = normaliser(concert.get("artiste", ""))
        compact = artiste.replace(" ", "")
        alias = [artiste] if artiste else []
        if "elgrandetoto" in compact:
            alias += ["toto", "elgrande toto", "el grande toto"]
        if "bo9al" in compact:
            alias += ["bo9al", "boqal", "bo9ale"]
        if any(len(nom) >= 3 and contient(texte, nom) for nom in alias):
            return artiste
    return None


def extraire(question, historique, concerts, maintenant):
    texte = normaliser(question)
    if procedure(texte):
        return {"action": "guide"}
    artiste = artiste_mentionne(texte, concerts)
    demande_date_artiste = artiste and re.search(r"\b(quand|quelle date|a quelle date)\b", texte)
    relance = bool(re.match(r"^(et\b|quand\b|ou\b|combien\b|lesquels\b|lesquelles\b|quels sont\b|quelles sont\b|quelle sont\b|leur\b|les prix\b|ces concerts\b|ceux\b)", texte))
    plan = {}
    if relance and not demande_date_artiste:
        for index in range(len(historique) - 1, -1, -1):
            if historique[index].get("role") == "user":
                precedent = extraire(historique[index].get("contenu", ""), historique[:index], concerts, maintenant)
                if precedent.get("action") == "catalogue":
                    plan.update(precedent)
                break
    if artiste:
        plan["artiste"] = artiste
    else:
        nom = re.search(r"\bconcerts? (?:de|du|avec) (.+?)(?=\s+(?:ce|en|a|le|la|pour)\b|$)", texte)
        periode_nom = bool(nom and (nom[1].split()[0] in ("ce", "cet", "cette", "ces", "demain", "samedi", "dimanche", "week", "weekend")
                                   or any(contient(nom[1], mot) for mot in (*MOIS, "semaine", "mois", "annee"))))
        if nom and not periode_nom and not any(contient(nom[1], mot) for mot in ("rap", "hip hop", "chaabi", "gnawa", "electro", "dj")):
            plan["artiste"] = nom[1].strip()
        if not nom:
            sujet = re.match(r"^(.{3,50}?) (?:aura|a|fait|donne|joue|vient|se produit)\b", texte)
            if sujet and sujet[1].split()[0] not in ("il", "ils", "elle", "on", "je", "tu", "vous", "ce", "cette", "quand", "ou", "est", "y", "concert", "concerts", "evenement", "evenements"):
                plan["artiste"] = sujet[1]
    for genre, aliases in GENRES.items():
        if any(contient(texte, alias) for alias in aliases):
            plan["genre"] = genre
            break
    for ville, aliases in VILLES.items():
        if any(contient(texte, alias) for alias in aliases):
            plan["ville"] = ville
            break
    periode = None
    if "mois prochain" in texte or "prochain mois" in texte:
        periode = "mois_prochain"
    elif "ce mois" in texte or "mois ci" in texte:
        periode = "ce_mois"
    elif "semaine prochaine" in texte:
        periode = "semaine_prochaine"
    elif "cette semaine" in texte:
        periode = "cette_semaine"
    elif "weekend" in texte or "week end" in texte or contient(texte, "samedi") or contient(texte, "dimanche"):
        periode = "prochain_weekend" if "prochain" in texte else "weekend"
        plan["jour_weekend"] = "samedi" if contient(texte, "samedi") and not contient(texte, "dimanche") else "dimanche" if contient(texte, "dimanche") and not contient(texte, "samedi") else None
    elif "apres demain" in texte:
        periode = "apres_demain"
    elif "demain" in texte:
        periode = "demain"
    elif "aujourd" in texte or "ce soir" in texte:
        periode = "aujourd_hui"
    elif "a venir" in texte or "tous les concerts" in texte:
        periode = "avenir"
    for index, mois in enumerate(MOIS, 1):
        if contient(texte, mois):
            annee = re.search(r"\b(20\d{2})\b", texte)
            annee = int(annee[1]) if annee else maintenant.year + (index < maintenant.month)
            jour = re.search(r"\b(\d{1,2})\s+" + mois + r"\b", texte)
            if jour:
                plan["date_debut"] = date(annee, index, int(jour[1])).isoformat()
                plan["date_fin"] = (date(annee, index, int(jour[1])) + timedelta(days=1)).isoformat()
            else:
                plan["date_debut"] = date(annee, index, 1).isoformat()
                plan["date_fin"] = date(annee + (index == 12), index % 12 + 1, 1).isoformat()
            periode = "dates"
            break
    explicite = re.search(r"\b(\d{1,2})[/.](\d{1,2})[/.](20\d{2})\b", question)
    if explicite:
        jour, mois, annee = map(int, explicite.groups())
        plan["date_debut"] = date(annee, mois, jour).isoformat()
        plan["date_fin"] = (date(annee, mois, jour) + timedelta(days=1)).isoformat()
        periode = "dates"
    if periode:
        plan["periode"] = periode
        if periode != "dates":
            plan.pop("date_debut", None)
            plan.pop("date_fin", None)
    budget = re.search(r"(?:moins de|maximum|max|budget|sous)\s*(\d+(?:[.,]\d+)?)", texte)
    if budget:
        plan["prix_max"] = float(budget[1].replace(",", "."))
    if "dispo" in texte or "place" in texte or "billet" in texte:
        plan["disponibles"] = True
    connu = plan or re.search(r"\b(concerts?|evenements?|rap|hiphop|weekend)\b", texte)
    if connu:
        plan["action"] = "catalogue"
        plan.setdefault("periode", "avenir")
    else:
        plan["action"] = "inconnu"
    return plan


def periode_recherche(plan, maintenant):
    periode = plan.get("periode", "avenir")
    jour = maintenant.date()
    debut, fin, libelle = maintenant, None, "à venir"
    if periode in ("ce_mois", "mois_prochain"):
        mois = jour.month + (periode == "mois_prochain")
        annee = jour.year + (mois > 12)
        mois = (mois - 1) % 12 + 1
        debut = datetime(annee, mois, 1, tzinfo=FUSEAU)
        fin = datetime(annee + (mois == 12), mois % 12 + 1, 1, tzinfo=FUSEAU)
        libelle = f"en {MOIS[mois - 1]} {annee}"
    elif periode in ("weekend", "prochain_weekend"):
        samedi = jour + timedelta(days=5 - jour.weekday())
        if periode == "prochain_weekend" and jour.weekday() >= 5:
            samedi += timedelta(days=7)
        debut = datetime.combine(samedi, time.min, FUSEAU)
        fin = debut + timedelta(days=2)
        if plan.get("jour_weekend") == "samedi":
            fin -= timedelta(days=1)
        elif plan.get("jour_weekend") == "dimanche":
            debut += timedelta(days=1)
        libelle = f"du {samedi:%d/%m/%Y} au {samedi + timedelta(days=1):%d/%m/%Y}"
    elif periode in ("aujourd_hui", "demain", "apres_demain"):
        jour += timedelta(days={"aujourd_hui": 0, "demain": 1, "apres_demain": 2}[periode])
        debut = datetime.combine(jour, time.min, FUSEAU)
        fin = debut + timedelta(days=1)
        libelle = f"le {jour:%d/%m/%Y}"
    elif periode in ("cette_semaine", "semaine_prochaine"):
        lundi = jour - timedelta(days=jour.weekday()) + timedelta(days=7 if periode == "semaine_prochaine" else 0)
        debut = datetime.combine(lundi, time.min, FUSEAU)
        fin = debut + timedelta(days=7)
        libelle = f"du {lundi:%d/%m/%Y} au {lundi + timedelta(days=6):%d/%m/%Y}"
    elif periode == "dates":
        debut = datetime.combine(date.fromisoformat(plan["date_debut"]), time.min, FUSEAU)
        fin = datetime.combine(date.fromisoformat(plan["date_fin"]), time.min, FUSEAU)
        if fin <= debut:
            raise ValueError("Période invalide")
        libelle = f"du {debut:%d/%m/%Y} au {fin - timedelta(days=1):%d/%m/%Y}"
    return max(debut, maintenant), fin, libelle


def carte(concert):
    return {"id": int(concert["id"]), "titre": str(concert.get("titre", "Concert")),
            "artiste": str(concert.get("artiste") or ""), "lieu": str(concert.get("lieu") or "Lieu non renseigné"),
            "date_concert": date_concert(concert).isoformat(), "prix": str(concert.get("prix_billet") or 0),
            "stock_disponible": max(0, int(concert.get("stock_disponible") or 0)),
            "a_photo": bool(concert.get("a_photo")), "genre": str(concert.get("genre") or "")}


def repondre_catalogue(question, historique=None, maintenant=None, charger=None, analyser=None):
    historique = historique or []
    maintenant = (maintenant or datetime.now(FUSEAU)).astimezone(FUSEAU)
    if procedure(normaliser(question)):
        return None
    try:
        concerts = (charger or charger_concerts)()
        plan = extraire(question, historique, concerts, maintenant)
        formulation_complexe = re.search(r"\b(avant|entre|noel|ete|hiver|printemps|automne|fin du|debut du|conseille|suggere|envie|musical|musicale|rapp|ce moi)\b", normaliser(question))
        if analyser and (plan["action"] == "inconnu" or formulation_complexe):
            interprete = analyser(question, historique, concerts, maintenant)
            if interprete:
                if plan.get("action") == "catalogue" and interprete.get("action") == "catalogue":
                    explicites = {cle: valeur for cle, valeur in plan.items()
                                  if cle != "action" and not (cle == "periode" and valeur == "avenir")}
                    plan = {**interprete, **explicites}
                else:
                    plan = interprete
        if plan.get("action") == "guide" or plan.get("action") == "inconnu":
            return None
        if plan.get("action") == "clarifier":
            return {"reponse": plan.get("clarification") or "Peux-tu préciser l’artiste, le genre ou la période recherchée ?", "sources": [], "concerts": []}
        if plan.get("ville"):
            for ville, aliases in VILLES.items():
                if any(contient(normaliser(plan["ville"]), alias) for alias in aliases):
                    plan["ville"] = ville
                    break
        debut, fin, periode = periode_recherche(plan, maintenant)
        selection = []
        for concert in concerts:
            date_evenement = date_concert(concert)
            if date_evenement < debut or (fin and date_evenement >= fin):
                continue
            if plan.get("genre") and normaliser(concert.get("genre", "")) != normaliser(plan["genre"]):
                continue
            contenu = normaliser(str(concert.get("artiste", "")) + " " + str(concert.get("titre", "")))
            if plan.get("artiste") and normaliser(plan["artiste"]) not in contenu:
                continue
            lieu = normaliser(str(concert.get("lieu", "")) + " " + str(concert.get("adresse", "")))
            if plan.get("ville") and normaliser(plan["ville"]) not in lieu:
                continue
            if plan.get("disponibles") and (concert.get("stock_disponible") or 0) <= 0:
                continue
            if plan.get("prix_max") is not None and float(concert.get("prix_billet") or 0) > float(plan["prix_max"]):
                continue
            selection.append(concert)
        selection.sort(key=lambda c: (date_concert(c), c.get("id", 0)))
    except (URLError, TimeoutError, OSError):
        return {"reponse": "Je ne peux pas consulter le catalogue en ce moment. Je ne peux donc pas confirmer les concerts ni leurs disponibilités. Réessaie dans quelques instants.", "sources": [], "concerts": []}
    except (ValueError, TypeError, KeyError):
        return {"reponse": "Peux-tu préciser la date ou reformuler ta recherche ? Je préfère vérifier plutôt que t’indiquer des concerts qui ne correspondent pas.", "sources": [], "concerts": []}
    libelles_genres = {"rap-hip-hop": "Rap / Hip-hop", "chaabi": "Chaabi", "gnawa": "Gnawa", "electro-dj": "Electro-DJ"}
    criteres = ", ".join(libelles_genres.get(str(plan[cle]), str(plan[cle]))
                         for cle in ("genre", "artiste", "ville") if plan.get(cle))
    precision = f" ({criteres})" if criteres else ""
    if not selection:
        return {"reponse": f"Je ne trouve aucun concert{precision} correspondant à ta recherche {periode} dans le catalogue publié de TickVibe.", "sources": SOURCE, "concerts": []}
    # Les cartes viennent exclusivement des lignes du catalogue, jamais du modèle.
    cartes = [carte(concert) for concert in selection[:8]]
    nombre = f"{len(selection)} concert" + ("s" if len(selection) > 1 else "")
    lignes = [f"J’ai trouvé {nombre}{precision} {periode}. Clique sur une carte pour voir le concert."]
    for concert in cartes:
        date_locale = datetime.fromisoformat(concert["date_concert"])
        stock = concert["stock_disponible"]
        lignes.append(f"• {concert['titre']} — {date_locale:%d/%m/%Y à %H:%M}, {concert['lieu']} · {concert['prix']} MAD · "
                      + (f"{stock} place(s) disponible(s)" if stock else "complet"))
    if len(selection) > 8:
        lignes.append("Les 8 premiers résultats sont affichés. Précise un artiste ou une ville pour affiner.")
    return {"reponse": "\n\n".join(lignes), "sources": SOURCE, "concerts": cartes}
