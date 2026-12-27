/**
 * Déclenche l'alerte « secrets à changer » après le départ d'un membre (CRY-28, RG-33).
 * À appeler dans la transaction du retrait ou du départ volontaire.
 *
 * On liste les secrets que la personne a réellement révélés dans ce projet, d'après le journal
 * d'audit (ses lignes restent après son départ, RG-32). Un secret supprimé a perdu son secretId
 * dans le journal : il sort donc tout seul de la liste.
 *
 * @param transaction client Prisma de la transaction en cours
 * @param options.createWhenEmpty true : crée l'alerte même sans secret (retrait)
 *                                false : ne crée rien si la personne n'a rien révélé (départ)
 * @returns l'alerte créée, ou null
 */
export async function triggerDepartureAlert(transaction, { projectId, userId, createWhenEmpty }) {
  const revealed = await transaction.auditLog.findMany({
    where: {
      projetId: projectId,
      auteurId: userId,
      type: 'REVELATION_SECRET',
      resultat: 'REUSSI',
      secretId: { not: null },
    },
    select: { secretId: true },
    distinct: ['secretId'],
  });

  if (revealed.length === 0 && !createWhenEmpty) return null;

  const alert = await transaction.alert.create({ data: {
    projetId: projectId,
    utilisateurId: userId,
    secrets: { create: revealed.map(({ secretId }) => ({ secretId })) },
  } });

  if (revealed.length > 0) {
    await notifyAdmins(transaction, { projectId, userId, count: revealed.length });
  }

  return alert;
}

/** Prévient les Admins restants qu'il y a des secrets à changer (CRY-36, RG-34). */
async function notifyAdmins(transaction, { projectId, userId, count }) {
  const admins = await transaction.membership.findMany({
    where: { projetId: projectId, role: 'ADMIN', utilisateurId: { not: userId } },
    select: { utilisateurId: true, projet: { select: { nom: true } } },
  });
  if (admins.length === 0) return;

  await transaction.notification.createMany({
    data: admins.map(({ utilisateurId, projet }) => ({
      utilisateurId,
      type: 'SECRETS_A_CHANGER',
      message: `Projet « ${projet.nom} » : ${count} secret(s) à changer après le départ d'un membre.`,
    })),
  });
}