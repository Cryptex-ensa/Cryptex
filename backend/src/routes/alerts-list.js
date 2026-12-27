import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middlewares/require-auth.js';
import { listDepartureAlerts } from '../services/departure-alerts-list.js';
import { prisma } from '../services/prisma.js';

const paramsSchema = z.object({ id: z.uuid() });

export const alertsListRouter = Router();

// CRY-28 : les Admins consultent les alertes « secrets à changer » créées au départ d'un membre.
alertsListRouter.get('/:id/alertes', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  if (!params.success) {
    const error = new Error('Identifiant de projet invalide.');
    error.status = 400;
    return next(error);
  }
  const projectId = params.data.id;

  try {
    const membership = await prisma.membership.findUnique({
      where: { utilisateurId_projetId: { utilisateurId: request.auth.userId, projetId: projectId } },
      select: { role: true },
    });
    // Projet inexistant ou rôle insuffisant : même réponse, pour ne rien révéler.
    if (membership?.role !== 'ADMIN') {
      const error = new Error('Accès refusé : seul un Admin peut consulter les alertes.');
      error.status = 403;
      return next(error);
    }

    const alertes = await listDepartureAlerts(prisma, projectId);
    return response.status(200).json({ alertes });
  } catch (error) {
    return next(error);
  }
});
