import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { requireAuth } from '../middlewares/require-auth.js';

const paramsSchema = z.object({ id: z.uuid(), userId: z.uuid() });
const bodySchema = z.strictObject({
  role: z.enum(['ADMIN', 'DEVELOPPEUR', 'LECTEUR']),
});

export const membersRoleRouter = Router();

membersRoleRouter.put('/:id/members/:userId', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  const body = bodySchema.safeParse(request.body);
  if (!params.success || !body.success) {
    const error = new Error('Les données du changement de rôle sont invalides.');
    error.status = 400;
    return next(error);
  }

  const { id: projectId, userId } = params.data;
  const newRole = body.data.role;

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const project = await transaction.project.findUnique({
        where: { id: projectId },
        select: { id: true, nom: true },
      });
      if (!project) return { forbidden: true };

            // Verrou sur la ligne du projet : deux changements de rôle simultanés passent l'un après l'autre,
      // donc deux Admins ne peuvent pas se rétrograder mutuellement en même temps.
      await transaction.$queryRaw`SELECT "id" FROM "projets" WHERE "id" = ${projectId}::uuid FOR UPDATE`;

      const caller = await transaction.membership.findUnique({
        where: { utilisateurId_projetId: { utilisateurId: request.auth.userId, projetId: projectId } },
        select: { role: true },
      });
      if (caller?.role !== 'ADMIN') {
        await transaction.auditLog.create({ data: {
          projetId: projectId,
          auteurId: request.auth.userId,
          type: 'CHANGEMENT_ROLE',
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

      // Même rôle : rien à faire (la requête est idempotente).
      if (target.role === newRole) return { updated: false };

      // RG-10 : le dernier Admin ne peut pas être rétrogradé.
      if (target.role === 'ADMIN') {
        const adminCount = await transaction.membership.count({
          where: { projetId: projectId, role: 'ADMIN' },
        });
        if (adminCount <= 1) return { lastAdmin: true };
      }

      await transaction.membership.update({
        where: { utilisateurId_projetId: { utilisateurId: userId, projetId: projectId } },
        data: { role: newRole },
      });
      await transaction.auditLog.create({ data: {
        projetId: projectId,
        auteurId: request.auth.userId,
        type: 'CHANGEMENT_ROLE',
        cible: target.utilisateur.email,
        detail: `Ancien rôle : ${target.role} → Nouveau rôle : ${newRole}`,
        resultat: 'REUSSI',
      } });

      // Inutile de se notifier soi-même.
      if (userId !== request.auth.userId) {
        await transaction.notification.create({ data: {
          utilisateurId: userId,
          type: 'ROLE_CHANGE',
          message: `Votre rôle dans le projet « ${project.nom} » est passé de ${target.role} à ${newRole}.`,
        } });
      }
      return { updated: true };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé : seul un Admin peut changer un rôle.');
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

    return response.status(200).json({ utilisateurId: userId, role: newRole });
  } catch (error) {
    return next(error);
  }
});