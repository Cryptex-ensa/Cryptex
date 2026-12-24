/**
 * Alertes « secrets à changer » d'un projet (CRY-28, RG-33), de la plus récente à la plus ancienne.
 *
 * Une alerte ne contient que les secrets encore à changer : quand un secret est modifié ou
 * supprimé, le backend le retire de ses alertes (secrets-update.js, secrets-delete.js).
 * Une alerte sans secret (retrait d'une personne qui n'avait rien révélé) signifie
 * « Aucun secret à changer ». Aucune valeur de secret n'est lue ni renvoyée.
 */
export async function listDepartureAlerts(db, projectId) {
  const alerts = await db.alert.findMany({
    where: { projetId: projectId },
    orderBy: [{ dateCreation: 'desc' }, { id: 'desc' }],
    select: {
      id: true,
      dateCreation: true,
      utilisateur: { select: { id: true, nom: true, email: true } },
      secrets: { select: { secret: { select: { id: true, nom: true, environnement: true } } } },
    },
  });

  return alerts.map(({ id, dateCreation, utilisateur, secrets }) => ({
    id,
    dateCreation,
    utilisateur,
    secrets: secrets
      .map(({ secret }) => ({ id: secret.id, nom: secret.nom, env: secret.environnement }))
      .sort((a, b) => a.env.localeCompare(b.env) || a.nom.localeCompare(b.nom)),
  }));
}
