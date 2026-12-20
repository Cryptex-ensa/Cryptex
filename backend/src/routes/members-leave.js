import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { requireAuth } from '../middlewares/require-auth.js';
import { triggerDepartureAlert } from '../services/departure-alert.js';

const paramsSchema = z.object({ id: z.uuid() });

export const membersLeaveRouter = Router();

// L'identité vient uniquement du jeton : personne ne peut faire partir quelqu'un d'autre par cette route.
membersLeaveRouter.post('/:id/leave', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  if (!params.success) {
    const error = new Error('Les paramètres du projet sont invalides.');
    error.status = 400;
    return next(error);
  }

  const projectId = params.data.id;
  const userId = request.auth.userId;

  try {
    const result = await prisma.$transaction(async (transaction) => {
      // Verrou sur la ligne du projet, pris EN PREMIER : deux départs, retraits ou changements
      // de rôle simultanés passent l'un après l'autre, donc deux Admins ne peuvent pas partir
      // en même temps. Tout ce qui est lu ensuite est lu sous verrou.
      await transaction.$queryRaw`SELECT "id" FROM "projets" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

      const project = await transaction.project.findUnique({
        where: { id: projectId },
        select: { id: true },
      });
      if (!project) return { forbidden: true };

      const membership = await transaction.membership.findUnique({
        where: { utilisateurId_projetId: { utilisateurId: userId, projetId: projectId } },
        select: { role: true, utilisateur: { select: { email: true } } },
      });

      if (!membership) {
        await transaction.auditLog.create({ data: {
          projetId: projectId,
          auteurId: userId,
          type: 'DEPART_VOLONTAIRE',
          cible: userId,
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      // RG-10 et RG-15 : le dernier Admin doit d'abord nommer un autre Admin.
      if (membership.role === 'ADMIN') {
        const adminCount = await transaction.membership.count({
          where: { projetId: projectId, role: 'ADMIN' },
        });
        if (adminCount <= 1) return { lastAdmin: true };
      }

      // RG-14 : l'accès est coupé immédiatement.
      await transaction.membership.delete({
        where: { utilisateurId_projetId: { utilisateurId: userId, projetId: projectId } },
      });
      await transaction.auditLog.create({ data: {
        projetId: projectId,
        auteurId: userId,
        type: 'DEPART_VOLONTAIRE',
        cible: membership.utilisateur.email,
        detail: `Rôle : ${membership.role}`,
        resultat: 'REUSSI',
      } });

      // CRY-28 : alerte des secrets à changer, seulement si la personne en avait révélé (US-10c, critère 6).
      await triggerDepartureAlert(transaction, { projectId, userId, createWhenEmpty: false });

      return { left: true };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé au projet.');
      error.status = 403;
      return next(error);
    }

    if (result.lastAdmin) {
      const error = new Error('Nommez un autre Admin avant de quitter le projet.');
      error.status = 409;
      return next(error);
    }

    return response.status(204).end();
  } catch (error) {
    return next(error);
  }
});