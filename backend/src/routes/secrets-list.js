import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { requireAuth } from '../middlewares/require-auth.js';

const paramsSchema = z.object({ id: z.uuid() });
const querySchema = z.object({
  env: z.enum(['DEV', 'TEST', 'PROD']).optional(),
  q: z.string().trim().max(160).optional(),
  recents: z.enum(['true', 'false']).optional(),

});

export const secretsListRouter = Router();

secretsListRouter.get('/:id/secrets', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  const query = querySchema.safeParse(request.query);
  if (!params.success || !query.success) {
    const error = new Error('Les paramètres de recherche sont invalides.');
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

      const membership = await transaction.membership.findUnique({
        where: { utilisateurId_projetId: { utilisateurId: request.auth.userId, projetId: params.data.id } },
        select: { role: true },
      });
      if (!membership) {
        await transaction.auditLog.create({ data: {
          projetId: params.data.id,
          auteurId: request.auth.userId,
          type: 'ACCES_PROJET',
          cible: 'Liste des secrets',
          environnement: query.data.env,
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const secrets = await transaction.secret.findMany({
        where: {
          projetId: params.data.id,
          ...(query.data.env ? { environnement: query.data.env } : {}),
          ...(query.data.q ? { nom: { contains: query.data.q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } } : {}),
          ...(query.data.recents === 'true' ? { dateModification: { gte: sevenDaysAgo } } : {}),

        },
        orderBy: { nom: 'asc' },
        select: { id: true, nom: true, dateModification: true },
      });
      return {
        role: membership.role,
        secrets: secrets.map(({ id, nom, dateModification }) => ({
          id,
          nom,
          ...(dateModification && dateModification >= sevenDaysAgo
            ? { modifieLe: dateModification }
            : {}),
        })),
      };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé au projet.');
      error.status = 403;
      return next(error);
    }
    return response.status(200).json({ secrets: result.secrets, role: result.role });
  } catch (error) {
    return next(error);
  }
});
