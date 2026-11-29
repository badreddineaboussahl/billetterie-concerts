# TickVibe

Plateforme web de billetterie de concerts musicaux.

Projet du module Distributed Systems, Master d’Excellence ADIA, Faculté des sciences Agadir, année universitaire 2026–2027.

## Fonctionnalités

- Inscription, connexion et profil client.
- Catalogue de concerts, recherche, filtres et annuaire des artistes.
- Favoris et notifications.
- Zones STANDARD, VIP et BACKSTAGE PASS avec tarifs et disponibilités.
- Panier, vérification du stock au paiement et achat simulé Visa ou Mastercard.
- Consultation et téléchargement des billets PDF avec référence et code-barres.
- Annulation des billets et demandes de remboursement examinées par l’administrateur.
- Gestion des concerts, zones, artistes et bannières vidéo.
- Tableau de bord et suivi de la billetterie.

Le paiement est simulé : aucun débit bancaire réel n’est effectué.

## Organisation

```text
projet_ds/
├── frontend/                     # React, TypeScript, Vite et Nginx
├── billetterie-backend/
│   └── billetterie-backend/       # Java 21 et Spring Boot
├── compose.yaml                  # Frontend, backend et PostgreSQL
├── .env.example
├── .dockerignore
├── .gitignore
└── README.md
```

## Prérequis

- Java 21 pour le backend.
- Node.js 22 et npm pour le frontend.
- PostgreSQL avec une base `billetterie` initialisée avec le schéma métier du projet.
- Docker Desktop et Docker Compose pour le lancement en conteneurs.

Les scripts `schema-*.sql` complètent les tables de base existantes ; ils ne constituent pas une initialisation complète d’une base vide. La sauvegarde de la base locale n’est pas versionnée car elle peut contenir des données personnelles.

## Lancement local

Dans un terminal PowerShell ouvert dans le projet, définir le mot de passe de la base puis lancer le backend :

```powershell
$env:DB_PASSWORD = 'votre_mot_de_passe_local'
cd .\billetterie-backend\billetterie-backend
.\mvnw.cmd spring-boot:run
```

Dans un second terminal, depuis le dossier `frontend` :

```powershell
npm ci
npm run dev
```

Interface : `http://localhost:5173`. Backend : `http://localhost:8080`.

## Docker Compose

Copier `.env.example` vers `.env` et définir `DB_PASSWORD` avec un mot de passe local. Le fichier `.env` est lu par Compose ; pour un lancement Spring Boot hors Docker, utiliser la variable d’environnement du terminal.

```powershell
docker compose up --build
```

La base PostgreSQL doit disposer du schéma métier attendu pour que le backend démarre. Les données PostgreSQL sont conservées dans le volume `postgres_data`.

## Vérification

Frontend, depuis `frontend` :

```powershell
npm run build
```

Backend, depuis `billetterie-backend/billetterie-backend` :

```powershell
.\mvnw.cmd -DskipTests package
```

Le test de chargement du contexte Spring dépend d’une base PostgreSQL configurée. La construction sans tests vérifie la compilation et la création de l’application.
