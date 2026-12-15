import { Router } from 'express';
import { prisma } from '../services/prisma.js';
import { requireAuth } from '../middlewares/require-auth.js';

export const projectsListRouter = Router();

projectsListRouter.get('/', requireAuth, async (request, response, next) => {
  try {
    const memberships = await prisma.membership.findMany({
      where: { utilisateurId: request.auth.userId },
      select: {
        role: true,
        projet: { select: { id: true, nom: true } },
      },
    });

    return response.status(200).json(memberships.map(({ projet, role }) => ({
      id: projet.id,
      nom: projet.nom,
      role,
    })));
  } catch (error) {
    return next(error);
  }
});
