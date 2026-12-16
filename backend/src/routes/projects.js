import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../services/prisma.js';
import { requireAuth } from '../middlewares/require-auth.js';

const projectSchema = z.strictObject({
  nom: z.string().trim().min(1, 'Le nom du projet est obligatoire.').max(160, 'Le nom du projet est trop long.'),
});

export const projectsRouter = Router();

projectsRouter.post('/', requireAuth, async (request, response, next) => {
  const parsed = projectSchema.safeParse(request.body);

  if (!parsed.success) {
    const error = new Error('Les données du projet sont invalides.');
    error.status = 400;
    return next(error);
  }

  try {
    const project = await prisma.$transaction(async (transaction) => {
      const createdProject = await transaction.project.create({
        data: { nom: parsed.data.nom },
        select: { id: true, nom: true },
      });

      await transaction.membership.create({
        data: {
          utilisateurId: request.auth.userId,
          projetId: createdProject.id,
          role: 'ADMIN',
        },
      });

      await transaction.auditLog.create({
        data: {
          projetId: createdProject.id,
          auteurId: request.auth.userId,
          type: 'CREATION_PROJET',
          cible: createdProject.nom,
          resultat: 'REUSSI',
        },
      });

      return createdProject;
    });

    return response.status(201).json({ ...project, role: 'ADMIN' });
  } catch (error) {
    return next(error);
  }
});
