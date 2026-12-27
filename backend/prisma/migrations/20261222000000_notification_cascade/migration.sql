-- CRY-36 : les notifications d'un compte sont supprimées avec lui.
ALTER TABLE "notifications" DROP CONSTRAINT "notifications_utilisateurId_fkey";
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_utilisateurId_fkey"
  FOREIGN KEY ("utilisateurId") REFERENCES "utilisateurs"("id") ON DELETE CASCADE ON UPDATE CASCADE;