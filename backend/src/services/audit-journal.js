/** Construit le filtre Prisma du journal : les filtres présents se combinent (ET). */
export function buildAuditWhere(projectId, { type, auteur, env, resultat, du, au } = {}) {
  return {
    projetId: projectId,
    ...(type ? { type } : {}),
    ...(auteur ? { auteurId: auteur } : {}),
    ...(env ? { environnement: env } : {}),
    ...(resultat ? { resultat } : {}),
    ...(du || au ? {
      dateHeure: {
        // Journées entières en UTC : « du » et « au » sont inclus.
        ...(du ? { gte: new Date(`${du}T00:00:00.000Z`) } : {}),
        ...(au ? { lte: new Date(`${au}T23:59:59.999Z`) } : {}),
      },
    } : {}),
  };
}

/** Lit une page du journal d'un projet, de la plus récente à la plus ancienne. */
export async function listAuditActions(db, { projectId, page, limite, ...filters }) {
  const where = buildAuditWhere(projectId, filters);

  const actions = await db.auditLog.findMany({
    where,
    // id départage deux lignes écrites à la même milliseconde : pagination stable.
    orderBy: [{ dateHeure: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * limite,
    take: limite,
    select: {
      id: true,
      type: true,
      cible: true,
      environnement: true,
      detail: true,
      resultat: true,
      dateHeure: true,
      auteur: { select: { id: true, nom: true, email: true } },
    },
  });

  const total = await db.auditLog.count({ where });

  return { actions, total };
}