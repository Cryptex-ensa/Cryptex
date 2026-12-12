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
_À compléter après la mise en place de Docker (CRY-40)._

En attendant, pour lancer le front :
```bash
cd frontend
npm install
npm run dev
```

## Sécurité
Aucun secret réel dans le dépôt : les variables sensibles vont dans `.env` (ignoré par Git), un `.env.example` montre le format.