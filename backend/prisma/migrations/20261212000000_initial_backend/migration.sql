CREATE TYPE "Role" AS ENUM ('ADMIN', 'DEVELOPPEUR', 'LECTEUR');
CREATE TYPE "Environment" AS ENUM ('DEV', 'TEST', 'PROD');
CREATE TYPE "AuditAction" AS ENUM ('CREATION_PROJET', 'AJOUT_SECRET', 'MODIFICATION_SECRET', 'SUPPRESSION_SECRET', 'REVELATION_SECRET', 'AJOUT_MEMBRE', 'RETRAIT_MEMBRE', 'DEPART_VOLONTAIRE', 'CHANGEMENT_ROLE', 'ACCES_PROJET', 'CONSULTATION_JOURNAL');
CREATE TYPE "AuditResult" AS ENUM ('REUSSI', 'REFUSE');
CREATE TYPE "NotificationType" AS ENUM ('SECRET_MODIFIE', 'AJOUT_AU_PROJET', 'ROLE_CHANGE', 'SECRETS_A_CHANGER');

CREATE TABLE "utilisateurs" (
    "id" UUID NOT NULL,
    "nom" VARCHAR(120) NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "motDePasseHash" VARCHAR(255) NOT NULL,
    CONSTRAINT "utilisateurs_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "projets" (
    "id" UUID NOT NULL,
    "nom" VARCHAR(160) NOT NULL,
    "dateCreation" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "projets_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "membres" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "projetId" UUID NOT NULL,
    "role" "Role" NOT NULL,
    "dateAjout" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "membres_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "secrets" (
    "id" UUID NOT NULL,
    "projetId" UUID NOT NULL,
    "nom" VARCHAR(160) NOT NULL,
    "environnement" "Environment" NOT NULL,
    "valeurChiffree" TEXT NOT NULL,
    "iv" VARCHAR(64) NOT NULL,
    "tag" VARCHAR(64) NOT NULL,
    "dateCreation" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dateModification" TIMESTAMPTZ(3),
    CONSTRAINT "secrets_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "actions_journal" (
    "id" UUID NOT NULL,
    "projetId" UUID NOT NULL,
    "auteurId" UUID NOT NULL,
    "type" "AuditAction" NOT NULL,
    "cible" VARCHAR(255) NOT NULL,
    "secretId" UUID,
    "environnement" "Environment",
    "detail" TEXT,
    "dateHeure" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resultat" "AuditResult" NOT NULL,
    CONSTRAINT "actions_journal_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "alertes" (
    "id" UUID NOT NULL,
    "projetId" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "dateCreation" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "alertes_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "alertes_secrets" (
    "alerteId" UUID NOT NULL,
    "secretId" UUID NOT NULL,
    CONSTRAINT "alertes_secrets_pkey" PRIMARY KEY ("alerteId", "secretId")
);
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "utilisateurId" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "message" TEXT NOT NULL,
    "dateCreation" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lue" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "utilisateurs_email_key" ON "utilisateurs"("email");
CREATE UNIQUE INDEX "membres_utilisateurId_projetId_key" ON "membres"("utilisateurId", "projetId");
CREATE INDEX "membres_projetId_role_idx" ON "membres"("projetId", "role");
CREATE UNIQUE INDEX "secrets_projetId_environnement_nom_key" ON "secrets"("projetId", "environnement", "nom");
CREATE INDEX "secrets_projetId_environnement_idx" ON "secrets"("projetId", "environnement");
CREATE INDEX "actions_journal_projetId_dateHeure_idx" ON "actions_journal"("projetId", "dateHeure");
CREATE INDEX "actions_journal_auteurId_dateHeure_idx" ON "actions_journal"("auteurId", "dateHeure");
CREATE INDEX "actions_journal_secretId_idx" ON "actions_journal"("secretId");
CREATE INDEX "alertes_projetId_dateCreation_idx" ON "alertes"("projetId", "dateCreation");
CREATE INDEX "alertes_utilisateurId_idx" ON "alertes"("utilisateurId");
CREATE INDEX "alertes_secrets_secretId_idx" ON "alertes_secrets"("secretId");
CREATE INDEX "notifications_utilisateurId_lue_dateCreation_idx" ON "notifications"("utilisateurId", "lue", "dateCreation");

ALTER TABLE "membres" ADD CONSTRAINT "membres_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "membres" ADD CONSTRAINT "membres_projetId_fkey" FOREIGN KEY ("projetId") REFERENCES "projets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "secrets" ADD CONSTRAINT "secrets_projetId_fkey" FOREIGN KEY ("projetId") REFERENCES "projets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "actions_journal" ADD CONSTRAINT "actions_journal_projetId_fkey" FOREIGN KEY ("projetId") REFERENCES "projets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "actions_journal" ADD CONSTRAINT "actions_journal_auteurId_fkey" FOREIGN KEY ("auteurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "actions_journal" ADD CONSTRAINT "actions_journal_secretId_fkey" FOREIGN KEY ("secretId") REFERENCES "secrets"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "alertes" ADD CONSTRAINT "alertes_projetId_fkey" FOREIGN KEY ("projetId") REFERENCES "projets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "alertes" ADD CONSTRAINT "alertes_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "alertes_secrets" ADD CONSTRAINT "alertes_secrets_alerteId_fkey" FOREIGN KEY ("alerteId") REFERENCES "alertes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "alertes_secrets" ADD CONSTRAINT "alertes_secrets_secretId_fkey" FOREIGN KEY ("secretId") REFERENCES "secrets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_utilisateurId_fkey" FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
