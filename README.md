# TickVibe

Plateforme de billetterie de concerts musicaux avec assistant IA local.

Projet du module Distributed Systems, Master d’Excellence ADIA, Faculté des sciences Agadir, année universitaire 2026–2027.

## Fonctionnalités

- Comptes, profils et espaces client et administrateur.
- Concerts, artistes, filtres, favoris et bannières vidéo.
- Zones STANDARD, VIP et BACKSTAGE PASS avec tarifs et disponibilités.
- Panier, paiement simulé Visa ou Mastercard et contrôle des stocks à l’achat.
- Billets PDF avec référence et code-barres.
- Annulations, demandes de remboursement et notifications.
- Assistant local : aide documentaire RAG, recherche de concerts et cartes cliquables.
- Consultation des billets personnels dans le chatbot, avec contrôle du compte dans le backend.

Le paiement est simulé : aucun débit bancaire réel n’est effectué.

## Organisation

```text
projet_ds/
├── frontend/                       # React, TypeScript et Nginx
├── billetterie-backend/
│   └── billetterie-backend/         # Spring Boot, achats, PDF et client gRPC
├── assistant-ai/                   # Python, RAG, ChromaDB et serveur gRPC
├── proto/assistant.proto           # Contrat partagé Java/Python
├── compose.yaml
├── .env.example
├── .dockerignore
└── .gitignore
```

Les requêtes web passent par Nginx et Spring Boot. Le backend accède à PostgreSQL et communique avec le service Python via gRPC. Le service Python utilise Ollama pour la génération locale et ChromaDB pour la recherche documentaire. Les données de billets personnels ne sont pas envoyées à Ollama.

## Prérequis

- Docker Desktop et Docker Compose pour les conteneurs.
- Java 21, Node.js 22, Python 3.12 et Ollama pour le lancement local hors conteneurs.
- Une base PostgreSQL `billetterie` contenant le schéma métier attendu.

Les scripts `schema-*.sql` du backend complètent les tables de base existantes ; ils ne constituent pas à eux seuls une initialisation complète d’une base vide. La sauvegarde de la base locale, qui peut contenir des données personnelles, n’est pas publiée.

## Configuration

Copier `.env.example` vers `.env` et renseigner `DB_PASSWORD` avec un mot de passe local. Compose lit ce fichier. Pour Spring Boot lancé hors Docker, définir aussi la variable d’environnement `DB_PASSWORD` dans le terminal.

Les environnements installés, les secrets, les dépendances compilées, les modèles et l’index vectoriel généré sont exclus du dépôt.

## Docker Compose

Depuis la racine du projet :

```powershell
docker compose up -d ollama
docker compose exec ollama ollama pull qwen3:1.7b
docker compose up --build -d
```

La base PostgreSQL doit être initialisée avec le schéma métier du projet pour que le backend démarre. L’index documentaire est construit au démarrage du conteneur Python. Le premier lancement télécharge aussi le modèle d’embeddings ; il peut donc prendre du temps. Attendre la fin de l’indexation et le message de démarrage gRPC avant de tester la discussion.

- Interface : `http://localhost:5173`.
- Backend : `http://localhost:8080`.
- Service Python gRPC : port interne `50051`.
- Ollama : port interne `11434`.

Les volumes conservent PostgreSQL, les modèles Ollama et le cache Hugging Face. La commande `docker compose logs -f assistant` permet de suivre le démarrage du service Python.

## Lancement hors Docker

Backend, depuis `billetterie-backend/billetterie-backend` :

```powershell
$env:DB_PASSWORD = 'votre_mot_de_passe_local'
.\mvnw.cmd spring-boot:run
```

Frontend, depuis `frontend` :

```powershell
npm ci
npm run dev
```

Le guide d’installation Python, d’indexation et de test gRPC se trouve dans `assistant-ai/README.md`. Le modèle local est `qwen3:1.7b`.

## Vérifications

Depuis `frontend` : `npm run build`.

Depuis `assistant-ai`, après installation des dépendances : `python -m unittest discover -p "test_*.py"`.

Depuis `billetterie-backend/billetterie-backend` : `.\mvnw.cmd test-compile` pour compiler les sources et les tests. Les tests qui chargent le contexte Spring nécessitent PostgreSQL.
