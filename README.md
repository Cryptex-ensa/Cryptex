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
_À compléter après la mise en place de Docker (CRY-40)._

## Sécurité
Aucun secret réel dans le dépôt : les variables sensibles vont dans `.env` (ignoré par Git), un `.env.example` montre le format.