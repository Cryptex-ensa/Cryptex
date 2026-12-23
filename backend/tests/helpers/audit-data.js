import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../src/config/env.js';
import { prisma } from '../../src/services/prisma.js';

/** Crée un vrai utilisateur dans PostgreSQL et son jeton signé. */
export async function createActor(label) {
  const user = await prisma.user.create({
    data: {
      nom: `Audit ${label}`,
      email: `audit-${label}-${randomUUID()}@example.com`,
      motDePasseHash: 'test-hash',
    },
  });
  const token = jwt.sign({ id: user.id }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
  return { ...user, auth: `Bearer ${token}` };
}

/** Supprime uniquement les données créées par le fichier de test. */
export async function cleanup(projectIds, userIds) {
  const inProjects = { projetId: { in: projectIds } };
  await prisma.notification.deleteMany({ where: { utilisateurId: { in: userIds } } });
  await prisma.alert.deleteMany({ where: inProjects });
  await prisma.auditLog.deleteMany({ where: inProjects });
  await prisma.secret.deleteMany({ where: inProjects });
  await prisma.membership.deleteMany({ where: inProjects });
  await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}