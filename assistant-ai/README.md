# Assistant IA local TickVibe

Service Python de recherche documentaire et de discussion, accessible par gRPC. Il combine le guide TickVibe, le catalogue public et un modèle de langage local exécuté avec Ollama.

## Contenu de cette contribution

- `server.py` : service gRPC et méthode `Discuter`.
- `generation.py` : préparation du contexte et génération de la réponse.
- `catalogue_direct.py` : recherche et filtres des concerts.
- `comprehension.py` : interprétation locale des demandes avec Ollama.
- `ingestion.py` : découpage du guide et construction de l’index.
- `rag.py` et `recherche_hybride.py` : recherche sémantique et classement documentaire.
- `donnees/` : guide et exemples de questions.
- `assistant_pb2.py` et `assistant_pb2_grpc.py` : messages et service Python générés depuis le contrat Protobuf.
- `test_*.py` : tests des filtres, du contexte et du transport des données.
- `requirements.txt` et `Dockerfile` : dépendances et exécution en conteneur.
- `../proto/assistant.proto` : contrat partagé entre Java et Python.

Les environnements Python, les modèles téléchargés et la base vectorielle générée ne sont pas versionnés. Le guide et le programme d’indexation permettent de reconstruire l’index.

## Installation locale sous Windows

Prérequis : Python 3.12, Ollama et une connexion Internet pour le téléchargement initial des dépendances et modèles. Ouvrir PowerShell dans `assistant-ai`.

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
ollama pull qwen3:1.7b
.\.venv\Scripts\python.exe ingestion.py
```

Ollama doit être démarré et accessible à l’adresse `http://localhost:11434`. Le premier lancement du moteur d’embeddings télécharge également le modèle multilingue Sentence Transformers.

## Lancement et test

Premier terminal, dans `assistant-ai` :

```powershell
.\.venv\Scripts\python.exe server.py --reload
```

Le serveur écoute par défaut sur `127.0.0.1:50051`. Dans un second terminal, depuis le même dossier :

```powershell
.\.venv\Scripts\python.exe client_test.py
```

Les questions sur le guide peuvent être testées avec Ollama et l’index documentaire. La recherche des concerts nécessite le backend local accessible ou un catalogue fourni dans la requête gRPC. Les billets personnels restent gérés par Spring Boot et ne sont pas transmis à Ollama.

Tests automatisés sans téléchargement de modèle :

```powershell
.\.venv\Scripts\python.exe -m unittest discover -p "test_*.py"
```

## Configuration

| Variable | Utilisation |
| --- | --- |
| `GRPC_BIND` | Adresse d’écoute, par défaut `127.0.0.1:50051` |
| `OLLAMA_CHAT_URL` | API de discussion Ollama, par défaut `http://localhost:11434/api/chat` |
| `TICKVIBE_API_URL` | Backend public, par défaut `http://127.0.0.1:8080` |
| `HF_HOME` | Emplacement du cache Hugging Face |

En conteneur, le Dockerfile utilise `0.0.0.0:50051`. Il reconstruit l’index au démarrage avec `ingestion.py`, puis lance le serveur. Les adresses d’Ollama et du backend doivent être adaptées au réseau Docker lors de l’intégration.

## Régénérer les fichiers Protobuf

Depuis `assistant-ai` :

```powershell
.\.venv\Scripts\python.exe -m grpc_tools.protoc -I ../proto --python_out=. --grpc_python_out=. ../proto/assistant.proto
```

Toute modification du contrat doit être coordonnée avec le backend Java.

## Intégration à la plateforme

Le backend Java transmet les questions publiques et les données du catalogue via le contrat `proto/assistant.proto`. La fenêtre de discussion React affiche les réponses et les cartes. Les billets personnels restent traités dans Spring Boot. Le fichier Compose à la racine configure les adresses entre conteneurs.
