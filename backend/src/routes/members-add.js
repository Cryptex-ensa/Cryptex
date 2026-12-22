import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { requireAuth } from '../middlewares/require-auth.js';

const paramsSchema = z.object({ id: z.uuid() });
const bodySchema = z.strictObject({
  email: z.string()
    .trim()
    .toLowerCase()
    .pipe(z.email().max(320)),
  role: z.enum(['ADMIN', 'DEVELOPPEUR', 'LECTEUR']),
});

export const membersAddRouter = Router();

function alreadyMemberError() {
  const error = new Error('Cet utilisateur est déjà membre du projet.');
  error.status = 409;
  return error;
}

membersAddRouter.post('/:id/members', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  const body = bodySchema.safeParse(request.body);
  if (!params.success || !body.success) {
    const error = new Error('Les données du membre sont invalides.');
    error.status = 400;
    return next(error);
  }

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const project = await transaction.project.findUnique({
        where: { id: params.data.id },
        select: { id: true, nom: true },
      });
      if (!project) return { forbidden: true };

      const caller = await transaction.membership.findUnique({
        where: { utilisateurId_projetId: { utilisateurId: request.auth.userId, projetId: params.data.id } },
        select: { role: true },
      });
      if (caller?.role !== 'ADMIN') {
        await transaction.auditLog.create({ data: {
          projetId: params.data.id,
          auteurId: request.auth.userId,
          type: 'AJOUT_MEMBRE',
          cible: body.data.email,
          resultat: 'REFUSE',
        } });
        return { forbidden: true };
      }

      const target = await transaction.user.findUnique({
        where: { email: body.data.email },
        select: { id: true, nom: true, email: true },
      });
      if (!target) return { unknownUser: true };

      const alreadyMember = await transaction.membership.findUnique({
        where: { utilisateurId_projetId: { utilisateurId: target.id, projetId: params.data.id } },
        select: { id: true },
      });
      if (alreadyMember) return { alreadyMember: true };

      await transaction.membership.create({
        data: { utilisateurId: target.id, projetId: params.data.id, role: body.data.role },
      });
      await transaction.auditLog.create({ data: {
        projetId: params.data.id,
        auteurId: request.auth.userId,
        type: 'AJOUT_MEMBRE',
        cible: target.email,
        detail: `Rôle : ${body.data.role}`,
        resultat: 'REUSSI',
      } });
      await transaction.notification.create({ data: {
        utilisateurId: target.id,
        type: 'AJOUT_AU_PROJET',
        message: `Vous avez été ajouté au projet « ${project.nom} » avec le rôle ${body.data.role}.`,
      } });
      return { member: { id: target.id, nom: target.nom, email: target.email, role: body.data.role } };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé : seul un Admin peut ajouter un membre.');
      error.status = 403;
      return next(error);
    }
    if (result.unknownUser) {
      const error = new Error('Aucun compte avec cet e-mail.');
      error.status = 404;
      return next(error);
    }
    if (result.alreadyMember) {
      return next(alreadyMemberError());
    }
    return response.status(201).json(result.member);
  } catch (error) {
    // Deux ajouts simultanés du même utilisateur : la contrainte unique de la base tranche.
    if (error?.code === 'P2002') return next(alreadyMemberError());
    return next(error);
  }
});