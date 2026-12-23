-- CRY-23 : la cible du journal peut être un e-mail (jusqu'à 320 caractères).
ALTER TABLE "actions_journal" ALTER COLUMN "cible" TYPE VARCHAR(320);