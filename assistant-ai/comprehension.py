"""Interprétation locale des formulations que les filtres rapides ne reconnaissent pas."""
import json
import os
from urllib.request import Request, urlopen

SCHEMA = {
    "type": "object", "additionalProperties": False,
    "properties": {
        "action": {"type": "string", "enum": ["catalogue", "guide", "clarifier"]},
        "artiste": {"type": ["string", "null"]}, "ville": {"type": ["string", "null"]},
        "genre": {"type": ["string", "null"], "enum": [None, "rap-hip-hop", "chaabi", "gnawa", "electro-dj"]},
        "periode": {"type": "string", "enum": ["avenir", "ce_mois", "mois_prochain", "weekend", "prochain_weekend", "cette_semaine", "semaine_prochaine", "aujourd_hui", "demain", "dates"]},
        "date_debut": {"type": ["string", "null"]}, "date_fin": {"type": ["string", "null"]},
        "prix_max": {"type": ["number", "null"], "minimum": 0}, "disponibles": {"type": "boolean"},
        "clarification": {"type": ["string", "null"]},
    },
    "required": ["action", "artiste", "ville", "genre", "periode", "date_debut", "date_fin", "prix_max", "disponibles", "clarification"],
}


def analyser_recherche(question, historique, concerts, maintenant):
    artistes = sorted({str(c.get("artiste")) for c in concerts if c.get("artiste")})[:60]
    donnees = {
        "model": "qwen3:1.7b", "stream": False, "think": False, "format": SCHEMA,
        "messages": [
            {"role": "system", "content": (
                "Tu interprètes une recherche TickVibe, tu ne rédiges pas de programme de concert. "
                "Retourne uniquement le JSON demandé. Conserve les contraintes des relances (quand, où, lesquels). "
                "Une nouvelle recherche explicite remplace l’ancienne. action=catalogue pour une recherche d’événements, "
                "guide pour l’aide à la plateforme, clarifier si la demande est ambiguë. "
                "Les champs absents valent null. N’invente jamais d’artiste ni de date. "
                "Pour dates, date_debut est incluse, date_fin exclue, format YYYY-MM-DD. "
                f"Nous sommes le {maintenant:%Y-%m-%d} au Maroc. Artistes du catalogue : {json.dumps(artistes, ensure_ascii=False)}. "
                f"Schéma : {json.dumps(SCHEMA)}"
            )},
            {"role": "user", "content": json.dumps({"historique": historique[-6:], "question": question}, ensure_ascii=False)},
        ],
        "options": {"temperature": 0, "num_ctx": 4096, "num_predict": 350},
        "keep_alive": "1m",
    }
    requete = Request(os.getenv("OLLAMA_CHAT_URL", "http://127.0.0.1:11434/api/chat"), data=json.dumps(donnees).encode("utf-8"),
                      headers={"Content-Type": "application/json"}, method="POST")
    try:
        with urlopen(requete, timeout=45) as reponse:
            resultat = json.load(reponse)
        plan = json.loads(resultat["message"]["content"])
        if not isinstance(plan, dict) or plan.get("action") not in ("catalogue", "guide", "clarifier"):
            return None
        # Ne conserver que les clés attendues ; la sélection restera déterministe.
        plan = {cle: valeur for cle, valeur in plan.items() if cle in SCHEMA["properties"]}
        for cle in ("artiste", "ville", "genre", "date_debut", "date_fin", "clarification"):
            if plan.get(cle) is not None and not isinstance(plan[cle], str):
                return None
        if plan.get("genre") not in SCHEMA["properties"]["genre"]["enum"]:
            return None
        if plan.get("periode") not in SCHEMA["properties"]["periode"]["enum"]:
            return None
        if plan.get("prix_max") is not None and (isinstance(plan["prix_max"], bool) or not isinstance(plan["prix_max"], (float, int)) or plan["prix_max"] < 0):
            return None
        return plan
    except (OSError, ValueError, KeyError, TypeError):
        return {"action": "clarifier", "clarification": "Peux-tu préciser le genre, l’artiste, la ville ou la période ? Par exemple : concerts de rap à Rabat le mois prochain."}
