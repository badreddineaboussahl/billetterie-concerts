from pathlib import Path

import chromadb
from sentence_transformers import SentenceTransformer
from recherche_hybride import classer, sections_guide


DOSSIER = Path(__file__).resolve().parent
NOM_MODELE = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"

client = chromadb.PersistentClient(
    path=str(DOSSIER / "base_vectorielle")
)

collection = client.get_collection(
    name="tickvibe_guide_minilm_v1",
    embedding_function=None,
)

if collection.count() == 0:
    raise RuntimeError("L’index est vide. Lance ingestion.py.")

print("Chargement du moteur de recherche…")
modele = SentenceTransformer(NOM_MODELE)


def rechercher(question: str, limite: int = 3) -> list[dict]:
    question = question.strip()

    if not question:
        return []

    vecteur = modele.encode(
        [question],
        normalize_embeddings=True,
    ).tolist()

    resultats = collection.query(
        query_embeddings=vecteur,
        n_results=min(limite * 3, collection.count()),
        include=["documents", "metadatas", "distances"],
    )

    passages = []

    for texte, informations, distance in zip(
        resultats["documents"][0],
        resultats["metadatas"][0],
        resultats["distances"][0],
    ):
        passages.append({
            "texte": texte,
            "source": informations["source"],
            "passage": informations["passage"],
            "distance": distance,
        })

    fichier_guide = DOSSIER / "donnees" / "guide-tickvibe.txt"
    sections = sections_guide(fichier_guide.read_text(encoding="utf-8-sig")) if fichier_guide.exists() else []
    return classer(question, passages, sections, limite)


if __name__ == "__main__":
    print("Recherche TickVibe prête. Écris quitter pour terminer.")

    while True:
        question = input("\nVotre question > ").strip()

        if question.lower() == "quitter":
            break

        for resultat in rechercher(question):
            print(
                f"\nSource : {resultat['source']}"
                f" — passage {resultat['passage']}"
            )
            print(resultat["texte"])
