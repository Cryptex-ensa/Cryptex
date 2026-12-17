import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middlewares/require-auth.js';
import { prisma } from '../services/prisma.js';

const paramsSchema = z.object({ id: z.uuid(), secretId: z.uuid() });
export const secretsDeleteRouter = Router();

secretsDeleteRouter.delete('/:id/secrets/:secretId', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  if (!params.success) {
    const error = new Error('Les paramètres du secret sont invalides.');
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
        const deniedSecret = await transaction.secret.findFirst({
          where: { id: params.data.secretId, projetId: params.data.id },
          select: { id: true, nom: true, environnement: true },
        });
        await transaction.auditLog.create({ data: {
          projetId: params.data.id,
          auteurId: request.auth.userId,
          type: 'SUPPRESSION_SECRET',
          cible: deniedSecret?.nom ?? params.data.secretId,
          ...(deniedSecret ? {
            secretId: deniedSecret.id,
            environnement: deniedSecret.environnement,
          } : {}),
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      const secret = await transaction.secret.findFirst({
        where: { id: params.data.secretId, projetId: params.data.id },
        select: { id: true, nom: true, environnement: true },
      });
      if (!secret) return { notFound: true };

      const allowed = membership.role === 'ADMIN'
        || (membership.role === 'DEVELOPPEUR' && secret.environnement !== 'PROD');
      if (!allowed) {
        await transaction.auditLog.create({ data: {
          projetId: params.data.id,
          auteurId: request.auth.userId,
          type: 'SUPPRESSION_SECRET',
          cible: secret.nom,
          secretId: secret.id,
          environnement: secret.environnement,
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      await transaction.alertSecret.deleteMany({ where: { secretId: secret.id } });
      await transaction.alert.deleteMany({
        where: { projetId: params.data.id, secrets: { none: {} } },
      });

      await transaction.auditLog.create({ data: {
        projetId: params.data.id,
        auteurId: request.auth.userId,
        type: 'SUPPRESSION_SECRET',
        cible: secret.nom,
        secretId: secret.id,
        environnement: secret.environnement,
        resultat: 'REUSSI',
      } });
      await transaction.secret.delete({ where: { id: secret.id } });
      return { deleted: true };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé au projet ou à la suppression de ce secret.');
      error.status = 403;
      return next(error);
    }
    if (result.notFound) {
      const error = new Error('Secret introuvable dans ce projet.');
      error.status = 404;
      return next(error);
    }
    return response.status(204).end();
  } catch (error) {
    return next(error);
  }
});
