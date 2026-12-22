import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middlewares/require-auth.js';
import { listAuditActions } from '../services/audit-journal.js';
import { prisma } from '../services/prisma.js';

const paramsSchema = z.object({ id: z.uuid() });
const TYPES = [
  'CREATION_PROJET', 'AJOUT_SECRET', 'MODIFICATION_SECRET', 'SUPPRESSION_SECRET',
  'REVELATION_SECRET', 'AJOUT_MEMBRE', 'RETRAIT_MEMBRE', 'DEPART_VOLONTAIRE',
  'CHANGEMENT_ROLE', 'ACCES_PROJET', 'CONSULTATION_JOURNAL',
];

const querySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limite: z.coerce.number().int().min(1).max(50).default(50),
  type: z.enum(TYPES).optional(),
  auteur: z.uuid().optional(),
  env: z.enum(['DEV', 'TEST', 'PROD']).optional(),
  resultat: z.enum(['REUSSI', 'REFUSE']).optional(),
  du: z.iso.date().optional(),
  au: z.iso.date().optional(),
}).refine(({ du, au }) => !du || !au || du <= au);

export const auditListRouter = Router();

auditListRouter.get('/:id/audit', requireAuth, async (request, response, next) => {
  const params = paramsSchema.safeParse(request.params);
  const query = querySchema.safeParse(request.query);
  if (!params.success || !query.success) {
    const error = new Error('Les paramètres du journal sont invalides.');
    error.status = 400;
    return next(error);
  }

  const projectId = params.data.id;

  try {
    const result = await prisma.$transaction(async (transaction) => {
      const project = await transaction.project.findUnique({
        where: { id: projectId },
        select: { id: true },
      });
      if (!project) return { forbidden: true };

      const membership = await transaction.membership.findUnique({
        where: { utilisateurId_projetId: { utilisateurId: request.auth.userId, projetId: projectId } },
        select: { role: true },
      });

      const trace = {
        projetId: projectId,
        auteurId: request.auth.userId,
        type: 'CONSULTATION_JOURNAL',
        cible: "Journal d'audit",
      };

      if (membership?.role !== 'ADMIN') {
        await transaction.auditLog.create({ data: { ...trace, resultat: 'REFUSE' } });
        return { forbidden: true };
      }

      const journal = await listAuditActions(transaction, { projectId, ...query.data });
      // Écrite après la lecture : la consultation en cours n'apparaît pas dans sa propre réponse.
      await transaction.auditLog.create({ data: { ...trace, resultat: 'REUSSI' } });
      return { journal };
    });

    if (result.forbidden) {
      const error = new Error('Accès refusé : seul un Admin peut consulter le journal.');
      error.status = 403;
      return next(error);
    }
    return response.status(200).json(result.journal);
  } catch (error) {
    return next(error);
  }
});