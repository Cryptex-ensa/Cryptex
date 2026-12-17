import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middlewares/require-auth.js';
import { encryptSecret } from '../services/encryption.js';
import { prisma } from '../services/prisma.js';

const paramsSchema = z.object({ id: z.uuid(), secretId: z.uuid() });
const bodySchema = z.strictObject({ valeur: z.string().min(1) });

export const secretsUpdateRouter = Router();

secretsUpdateRouter.put('/:id/secrets/:secretId', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  const body = bodySchema.safeParse(request.body);
  if (!params.success || !body.success) {
    const error = new Error('Les données du secret sont invalides.');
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
          type: 'MODIFICATION_SECRET',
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
          type: 'MODIFICATION_SECRET',
          cible: secret.nom,
          secretId: secret.id,
          environnement: secret.environnement,
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      const dateModification = new Date();
      const updatedSecret = await transaction.secret.update({
        where: { id: secret.id },
        data: { ...encryptSecret(body.data.valeur), dateModification },
        select: { id: true, nom: true, environnement: true, dateModification: true },
      });

      await transaction.auditLog.create({ data: {
        projetId: params.data.id,
        auteurId: request.auth.userId,
        type: 'MODIFICATION_SECRET',
        cible: updatedSecret.nom,
        secretId: updatedSecret.id,
        environnement: updatedSecret.environnement,
        resultat: 'REUSSI',
      } });

      const memberships = await transaction.membership.findMany({
        where: { projetId: params.data.id },
        select: { utilisateurId: true },
      });
      await transaction.notification.createMany({
        data: memberships.map(({ utilisateurId }) => ({
          utilisateurId,
          type: 'SECRET_MODIFIE',
          message: `Le secret ${updatedSecret.nom} a été modifié dans l’environnement ${updatedSecret.environnement}.`,
        })),
      });

      await transaction.alertSecret.deleteMany({ where: { secretId: updatedSecret.id } });
      await transaction.alert.deleteMany({
        where: { projetId: params.data.id, secrets: { none: {} } },
      });

      return { secret: updatedSecret };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé au projet ou à la modification de ce secret.');
      error.status = 403;
      return next(error);
    }
    if (result.notFound) {
      const error = new Error('Secret introuvable dans ce projet.');
      error.status = 404;
      return next(error);
    }
    return response.status(200).json({
      id: result.secret.id,
      nom: result.secret.nom,
      env: result.secret.environnement,
      modifieLe: result.secret.dateModification,
    });
  } catch (error) {
    return next(error);
  }
});
