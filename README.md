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

## Installation et exécution
Prérequis : Docker Desktop.

1. Copier `.env.example` en `.env` et remplacer chaque valeur par une valeur aléatoire :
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
| API (back-end) | http://localhost:3000/api |
| PostgreSQL | non accessible depuis l'extérieur (réseau interne Docker) |

## Sécurité
- Aucun secret réel dans le dépôt : les variables sensibles vont dans `.env` (ignoré par Git), `.env.example` montre le format.
- Conteneurs sans droits root, base de données isolée, ports accessibles uniquement depuis la machine locale.
- Gitleaks vérifie à chaque push qu'aucun secret n'est versionné.