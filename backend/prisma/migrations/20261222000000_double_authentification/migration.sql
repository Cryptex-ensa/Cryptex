-- CRY-37 : double authentification (TOTP). Le secret est chiffré en AES-256-GCM comme les secrets.
ALTER TABLE "utilisateurs"
    ADD COLUMN "deuxFacteursActive" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "totpSecretChiffre" TEXT,
    ADD COLUMN "totpIv" VARCHAR(64),
    ADD COLUMN "totpTag" VARCHAR(64),
    ADD COLUMN "totpDernierPas" INTEGER;
