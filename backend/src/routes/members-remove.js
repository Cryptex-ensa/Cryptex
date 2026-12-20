import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { requireAuth } from '../middlewares/require-auth.js';

const paramsSchema = z.object({ id: z.uuid(), userId: z.uuid() });

export const membersRemoveRouter = Router();

membersRemoveRouter.delete('/:id/members/:userId', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  if (!params.success) {
    const error = new Error('Les paramètres du retrait sont invalides.');
    error.status = 400;
    return next(error);
  }

  const { id: projectId, userId } = params.data;

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const project = await transaction.project.findUnique({
        where: { id: projectId },
        select: { id: true },
      });
      if (!project) return { forbidden: true };

      // Verrou sur la ligne du projet : deux retraits ou changements de rôle simultanés
      // passent l'un après l'autre, donc le projet ne peut jamais se retrouver sans Admin.
      await transaction.$queryRaw`SELECT "id" FROM "projets" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

      const caller = await transaction.membership.findUnique({
        where: { utilisateurId_projetId: { utilisateurId: request.auth.userId, projetId: projectId } },
        select: { role: true },
      });
      if (caller?.role !== 'ADMIN') {
        await transaction.auditLog.create({ data: {
          projetId: projectId,
          auteurId: request.auth.userId,
          type: 'RETRAIT_MEMBRE',
          cible: userId,
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      const target = await transaction.membership.findUnique({
        where: { utilisateurId_projetId: { utilisateurId: userId, projetId: projectId } },
        select: { role: true, utilisateur: { select: { email: true } } },
      });
      if (!target) return { notMember: true };

      // RG-10 : le dernier Admin ne peut pas être retiré.
      if (target.role === 'ADMIN') {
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
        auteurId: request.auth.userId,
        type: 'RETRAIT_MEMBRE',
        cible: target.utilisateur.email,
        detail: `Rôle : ${target.role}`,
        resultat: 'REUSSI',
      } });

            // CRY-28 : déclenche l'alerte « secrets à changer » (RG-33). On liste les secrets que cette
      // personne a réellement révélés dans ce projet, d'après le journal d'audit (RG-32 : ses lignes restent).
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
      await transaction.alert.create({ data: {
        projetId: projectId,
        utilisateurId: userId,
        secrets: { create: revealed.map(({ secretId }) => ({ secretId })) },
      } });

      return { removed: true };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé : seul un Admin peut retirer un membre.');
      error.status = 403;
      return next(error);
    }
    if (result.notMember) {
      const error = new Error("Cet utilisateur n'est pas membre du projet.");
      error.status = 404;
      return next(error);
    }
    if (result.lastAdmin) {
      const error = new Error('Un projet doit toujours avoir au moins un Admin.');
      error.status = 409;
      return next(error);
    }
    return response.status(204).end();
  } catch (error) {
    return next(error);
  }
});