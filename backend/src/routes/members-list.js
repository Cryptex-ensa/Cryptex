import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { requireAuth } from '../middlewares/require-auth.js';

const paramsSchema = z.object({ id: z.uuid() });

export const membersListRouter = Router();

membersListRouter.get('/:id/members', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  if (!params.success) {
    const error = new Error('Les paramètres du projet sont invalides.');
    error.status = 400;
    return next(error);
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const project = await transaction.project.findUnique({
        where: { id: params.data.id },
        select: { id: true },
      });
      if (!project) return { forbidden: true };

      const caller = await transaction.membership.findUnique({
        where: { utilisateurId_projetId: { utilisateurId: request.auth.userId, projetId: params.data.id } },
        select: { role: true },
      });
      if (!caller) {
        await transaction.auditLog.create({ data: {
          projetId: params.data.id,
          auteurId: request.auth.userId,
          type: 'ACCES_PROJET',
          cible: 'Liste des membres',
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      const memberships = await transaction.membership.findMany({
        where: { projetId: params.data.id },
        orderBy: { dateAjout: 'asc' },
        select: {
          role: true,
          utilisateur: { select: { id: true, nom: true, email: true } },
        },
      });

      return {
        role: caller.role,
        members: memberships.map(({ role, utilisateur }) => ({
          id: utilisateur.id,
          nom: utilisateur.nom,
          email: utilisateur.email,
          role,
        })),
      };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé au projet.');
      error.status = 403;
      return next(error);
    }
    return response.status(200).json({ role: result.role, members: result.members });
  } catch (error) {
    return next(error);
  }
});