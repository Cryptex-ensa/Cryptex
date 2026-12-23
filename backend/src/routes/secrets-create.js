import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { encryptSecret } from '../services/encryption.js';
import { requireAuth } from '../middlewares/require-auth.js';

const paramsSchema = z.object({ id: z.uuid() });
const bodySchema = z.strictObject({
  nom: z.string().trim().min(1).max(160),
  valeur: z.string().min(1),
  env: z.enum(['DEV', 'TEST', 'PROD']),
});

export const secretsCreateRouter = Router();

secretsCreateRouter.post('/:id/secrets', requireAuth, async (request, response, next) => {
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
        await transaction.auditLog.create({ data: {
          projetId: params.data.id,
          auteurId: request.auth.userId,
          type: 'AJOUT_SECRET',
          cible: body.data.nom,
          environnement: body.data.env,
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      const allowed = membership.role === 'ADMIN'
        || (membership.role === 'DEVELOPPEUR' && body.data.env !== 'PROD');
      if (!allowed) {
        await transaction.auditLog.create({ data: {
          projetId: params.data.id,
          auteurId: request.auth.userId,
          type: 'AJOUT_SECRET',
          cible: body.data.nom,
          environnement: body.data.env,
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      const duplicate = await transaction.secret.findUnique({
        where: { projetId_environnement_nom: {
          projetId: params.data.id,
          environnement: body.data.env,
          nom: body.data.nom,
        } },
        select: { id: true },
      });
      if (duplicate) return { duplicate: true };

      const secret = await transaction.secret.create({
        data: {
          projetId: params.data.id,
          nom: body.data.nom,
          environnement: body.data.env,
          ...encryptSecret(body.data.valeur),
        },
        select: { id: true, nom: true, environnement: true },
      });
      await transaction.auditLog.create({ data: {
        projetId: params.data.id,
        auteurId: request.auth.userId,
        type: 'AJOUT_SECRET',
        cible: secret.nom,
        secretId: secret.id,
        environnement: secret.environnement,
        resultat: 'REUSSI',
      } });
      return { secret };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé au projet.');
      error.status = 403;
      return next(error);
    }
    if (result.duplicate) {
      const error = new Error('Un secret portant ce nom existe déjà dans cet environnement.');
      error.status = 409;
      return next(error);
    }
    return response.status(201).json({ id: result.secret.id, nom: result.secret.nom, env: result.secret.environnement });
  } catch (error) {
    if (error?.code === 'P2002') {
      const conflict = new Error('Un secret portant ce nom existe déjà dans cet environnement.');
      conflict.status = 409;
      return next(conflict);
    }
    return next(error);
  }
});
