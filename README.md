# Cryptex

Gestionnaire de secrets web — projet Agile, ENSA Tanger (Génie Informatique 4A).

## Équipe
- Hiba Ou Ben Haddou — coordination, front-end
- Salsabil — back-end
- Salma Ouled Bouyahya — qualité et documentation

## Structure du dépôt
- `frontend/` : React + Vite + Tailwind + daisyUI + React Router + Axios
- `backend/` : Node.js + Express + Prisma + PostgreSQL
- `docs/` : documentation du projet
- `.github/workflows/` : intégration continue (tests + Gitleaks)

## Stratégie de branches
- `main` : version livrée à la fin de chaque sprint (démo), pas de push direct
- `dev` : branche d'intégration (par défaut), reçoit les fonctionnalités pendant le sprint
- Une branche par ticket Jira, créée depuis `dev` : `feature/CRY-16-inscription`
- Fusion par Pull Request relue et approuvée par une autre membre : feature → dev, puis dev → main en fin de sprint
- Commits : `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:` + numéro du ticket

## Installation et exécution (Docker)
Prérequis : Docker Desktop.

1. Copier `.env.example` en `.env` et remplacer chaque valeur `a-remplacer` par une valeur aléatoire (une valeur différente par secret) :
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. Lancer l'application :
   ```bash
   docker compose up --build
   ```
3. Ouvrir http://localhost:5173

| Service | Adresse |
|---|---|
| Front-end | http://localhost:5173 |
| API (back-end) | http://localhost:3000 (routes métier sous `/api`) |
| Santé de l'API | http://localhost:3000/health |
| PostgreSQL | non accessible depuis l'extérieur (réseau interne Docker) |

Le conteneur backend applique les migrations Prisma versionnées (`backend/prisma/migrations/`) au démarrage, avant d'ouvrir l'API. Les données de la base persistent dans le volume `cryptex_postgres_data`.

## Backend (CRY-41)
API Node.js / Express en JavaScript. Prisma décrit les modèles PostgreSQL.

### Lancement local sans Docker
Prérequis : Node.js 22 ou plus et une instance PostgreSQL locale. Depuis `backend/` :

```sh
npm ci
Copy-Item .env.example .env   # PowerShell ; sous POSIX : cp .env.example .env
npx prisma migrate deploy
npm start
```

Configurer `DATABASE_URL` dans `backend/.env`. `PORT`, `NODE_ENV` et `CORS_ORIGIN` sont validés au démarrage. Le schéma peut être vérifié et le client généré avec `npm run prisma:validate` et `npm run prisma:generate`.

### Tests
Depuis `backend/` : `npm test`. Les tests actuels couvrent l'endpoint de santé et la réponse 404 ; ils n'ont pas besoin d'une base active.

## Sécurité
- Aucun secret réel dans le dépôt : les variables sensibles vont dans `.env` (ignoré par Git), `.env.example` montre le format.
- Conteneurs sans droits root, base de données isolée, ports accessibles uniquement depuis la machine locale.
- Gitleaks vérifie à chaque push qu'aucun secret n'est versionné.