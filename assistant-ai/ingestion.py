from pathlib import Path

import chromadb
from sentence_transformers import SentenceTransformer


DOSSIER = Path(__file__).resolve().parent
SOURCE = "guide-tickvibe.txt"
FICHIER = DOSSIER / "donnees" / SOURCE
NOM_MODELE = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"

texte = FICHIER.read_text(encoding="utf-8-sig").strip()

if not texte:
    raise SystemExit("Le guide TickVibe est vide. Remplis-le puis relance.")

print("Chargement du modèle multilingue…")
modele = SentenceTransformer(NOM_MODELE)

# Découpage en passages courts avec une partie commune entre deux passages.
tokens = modele.tokenizer.encode(texte, add_special_tokens=False)
passages = []

for debut in range(0, len(tokens), 80):
    morceau = tokens[debut:debut + 96]
    passage = modele.tokenizer.decode(
        morceau,
        skip_special_tokens=True,
    ).strip()

    if passage:
        passages.append(passage)

    if debut + 96 >= len(tokens):
        break

print(f"Calcul des vecteurs pour {len(passages)} passages…")
vecteurs = modele.encode(
    passages,
    normalize_embeddings=True,
    show_progress_bar=True,
).tolist()

# La base est conservée sur le disque.
client = chromadb.PersistentClient(path=str(DOSSIER / "base_vectorielle"))

collection = client.get_or_create_collection(
    name="tickvibe_guide_minilm_v1",
    embedding_function=None,
    configuration={"hnsw": {"space": "cosine"}},
    metadata={"modele": NOM_MODELE},
)

anciens_ids = collection.get(
    where={"source": SOURCE},
    include=[],
)["ids"]

identifiants = [
    f"guide-tickvibe-{index}"
    for index in range(len(passages))
]

collection.upsert(
    ids=identifiants,
    documents=passages,
    embeddings=vecteurs,
    metadatas=[
        {"source": SOURCE, "passage": index + 1}
        for index in range(len(passages))
    ],
)

# Retirer les anciens passages devenus inutiles après une modification du guide.
nouveaux_ids = set(identifiants)
ids_obsoletes = [
    identifiant
    for identifiant in anciens_ids
    if identifiant not in nouveaux_ids
]

if ids_obsoletes:
    collection.delete(ids=ids_obsoletes)

print(f"Indexation terminée : {len(passages)} passages enregistrés.")

# Première recherche pour vérifier l’index.
question = "Comment télécharger mon billet ?"
vecteur_question = modele.encode(
    [question],
    normalize_embeddings=True,
).tolist()

resultats = collection.query(
    query_embeddings=vecteur_question,
    n_results=min(3, len(passages)),
    include=["documents", "metadatas"],
)

print(f"\nQuestion de test : {question}")

for passage, informations in zip(
    resultats["documents"][0],
    resultats["metadatas"][0],
):
    print(f"\nSource : {informations['source']}")
    print(passage)