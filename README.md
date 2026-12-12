# Cryptex

Gestionnaire de secrets web — projet Agile, ENSA Tanger (Génie Informatique 4A).

## Équipe
- Hiba Ou Ben Haddou — coordination, front-end
- Salsabil — back-end
- Salma Ouled Bouyahya — qualité et documentation

## Structure du dépôt
- `frontend/` : React + Vite + Tailwind + daisyUI
- `backend/` : Node.js + Express + Prisma + PostgreSQL
- `docs/` : documentation du projet
- `.github/workflows/` : intégration continue (tests + Gitleaks)

## Stratégie de branches
- `main` : version stable, pas de push direct
- Une branche par ticket Jira : `feature/CRY-16-inscription`
- Chaque branche est fusionnée par une Pull Request relue par une autre membre
- Commits : `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:` + numéro du ticket

## Installation et exécution
### Backend (CRY-41)

Le backend est une API Node.js / Express en JavaScript. Prisma décrit les modèles PostgreSQL et les migrations versionnées se trouvent dans `backend/prisma/migrations/`.

#### Lancement avec Docker Compose

Prérequis : Docker avec Compose. Depuis la racine, créez `.env` à partir du modèle puis lancez les services :

```sh
Copy-Item .env.example .env   # PowerShell ; sous POSIX : cp .env.example .env
# Modifiez POSTGRES_PASSWORD dans .env avant tout usage partagé.
docker compose up --build
```

L'API répond sur <http://localhost:3000/health>. PostgreSQL est exposé sur le port 5432 et ses données persistent dans le volume `cryptex_postgres_data`. Le Compose fournit des identifiants locaux de développement uniquement ; définissez `POSTGRES_PASSWORD` dans un fichier `.env` local avant tout usage partagé. Le fichier `.env` est ignoré par Git.

Le conteneur backend applique les migrations versionnées au démarrage avant d'ouvrir l'API.

#### Lancement local du backend

Prérequis : Node.js 22 ou ultérieur et PostgreSQL. Depuis `backend/` :

```sh
npm ci
Copy-Item .env.example .env   # PowerShell ; sous POSIX : cp .env.example .env
npx prisma migrate deploy
npm start
```

Configurez `DATABASE_URL` dans `backend/.env` pour votre instance PostgreSQL. `PORT`, `NODE_ENV` et `CORS_ORIGIN` sont également validés au démarrage. Le schéma peut être vérifié et le client généré avec `npm run prisma:validate` et `npm run prisma:generate`.

#### Tests

Depuis `backend/`, exécutez `npm test`. Les tests actuels couvrent l'endpoint de santé et la réponse 404 ; ils n'ont pas besoin d'une base active. Aucune route métier, authentification ou fonction de chiffrement n'est encore implémentée par CRY-41.

## Sécurité
Aucun secret réel dans le dépôt : les variables sensibles vont dans `.env` (ignoré par Git), un `.env.example` montre le format.
