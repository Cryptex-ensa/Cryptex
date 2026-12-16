import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middlewares/require-auth.js';
import { decryptSecret } from '../services/encryption.js';
import { prisma } from '../services/prisma.js';

const paramsSchema = z.object({ id: z.uuid(), secretId: z.uuid() });
export const secretsRevealRouter = Router();

secretsRevealRouter.get('/:id/secrets/:secretId/reveal', requireAuth, async (request, response, next) => {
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
      if (!project) return { notFound: true };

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
          type: 'REVELATION_SECRET',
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
        select: { id: true, nom: true, environnement: true, valeurChiffree: true, iv: true, tag: true },
      });
      if (!secret) return { notFound: true };

      if (!['ADMIN', 'DEVELOPPEUR'].includes(membership.role)) {
        await transaction.auditLog.create({ data: {
          projetId: params.data.id,
          auteurId: request.auth.userId,
          type: 'REVELATION_SECRET',
          cible: secret.nom,
          secretId: secret.id,
          environnement: secret.environnement,
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      let valeur;
      try {
        valeur = decryptSecret(secret);
      } catch {
        await transaction.auditLog.create({ data: {
          projetId: params.data.id,
          auteurId: request.auth.userId,
          type: 'REVELATION_SECRET',
          cible: secret.nom,
          secretId: secret.id,
          environnement: secret.environnement,
          resultat: 'REFUSE',
          detail: 'Échec du contrôle d’intégrité.',
        } });
        return { integrityFailure: true };
      }

      await transaction.auditLog.create({ data: {
        projetId: params.data.id,
        auteurId: request.auth.userId,
        type: 'REVELATION_SECRET',
        cible: secret.nom,
        secretId: secret.id,
        environnement: secret.environnement,
        resultat: 'REUSSI',
      } });
      return { secret: { id: secret.id, nom: secret.nom, env: secret.environnement, valeur } };
    });

    if (result.notFound) {
      const error = new Error('Projet ou secret introuvable.');
      error.status = 404;
      return next(error);
    }
    if (result.forbidden) {
      const error = new Error('Accès refusé au projet ou à ce secret.');
      error.status = 403;
      return next(error);
    }
    if (result.integrityFailure) {
      const error = new Error('La valeur du secret n’a pas pu être vérifiée.');
      error.status = 500;
      return next(error);
    }
    return response.status(200).json(result.secret);
  } catch (error) {
    return next(error);
  }
});
