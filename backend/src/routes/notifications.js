import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middlewares/require-auth.js';
import { prisma } from '../services/prisma.js';

const querySchema = z.strictObject({ lue: z.enum(['true', 'false']).optional() });
const paramsSchema = z.object({ id: z.uuid() });
const bodySchema = z.strictObject({ lue: z.literal(true) });

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export const notificationsRouter = Router();

notificationsRouter.get('/', requireAuth, async (request, response, next) => {
  const query = querySchema.safeParse(request.query);
  if (!query.success) return next(httpError(400, 'Paramètres invalides.'));

  try {
    const notifications = await prisma.notification.findMany({
      where: {
        utilisateurId: request.auth.userId,
        ...(query.data.lue ? { lue: query.data.lue === 'true' } : {}),
      },
      orderBy: [{ dateCreation: 'desc' }, { id: 'desc' }],
      select: { id: true, type: true, message: true, dateCreation: true, lue: true },
    });
    return response.status(200).json(notifications);
  } catch (error) {
    return next(error);
  }
});

notificationsRouter.patch('/:id', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  const body = bodySchema.safeParse(request.body);
  if (!params.success || !body.success) return next(httpError(400, 'Données invalides.'));

  try {
    // Le filtre sur utilisateurId empêche de toucher la notification d'un autre.
    const { count } = await prisma.notification.updateMany({
      where: { id: params.data.id, utilisateurId: request.auth.userId },
      data: { lue: true },
    });
    if (count === 0) return next(httpError(404, 'Notification introuvable.'));
    return response.status(200).json({ id: params.data.id, lue: true });
  } catch (error) {
    return next(error);
  }
});

notificationsRouter.patch('/', requireAuth, async (request, response, next) => {
  try {
    await prisma.notification.updateMany({
      where: { utilisateurId: request.auth.userId, lue: false },
      data: { lue: true },
    });
    return response.status(204).end();
  } catch (error) {
    return next(error);
  }
});