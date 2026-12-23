import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('INTEGRATION - Pagination du journal avec PostgreSQL', () => {
  let admin; let projectId;
  const get = (query) => request(app)
    .get(`/projects/${projectId}/audit${query}`).set('Authorization', admin.auth);

  beforeAll(async () => {
    admin = await createActor('page-admin');
    const project = await prisma.project.create({
      data: {
        nom: `PAGE_${randomUUID()}`,
        memberships: { create: { utilisateurId: admin.id, role: 'ADMIN' } },
      },
    });
    projectId = project.id;
    // 60 lignes datées, de la plus ancienne (L00) à la plus récente (L59).
    await prisma.auditLog.createMany({
      data: Array.from({ length: 60 }, (_, i) => ({
        projetId: projectId,
        auteurId: admin.id,
        type: 'AJOUT_SECRET',
        cible: `L${String(i).padStart(2, '0')}`,
        resultat: 'REUSSI',
        dateHeure: new Date(Date.UTC(2026, 0, 1, 0, i)),
      })),
    });
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id]);
    await prisma.$disconnect();
  });

  it('page 1 : 50 lignes, de la plus récente à la plus ancienne', async () => {
    const { body } = await get('');
    expect(body.total).toBe(60);
    expect(body.actions).toHaveLength(50);
    expect(body.actions[0].cible).toBe('L59');
    expect(body.actions[49].cible).toBe('L10');
  });

  it('page 2 : le reste', async () => {
    // Le test précédent a ajouté sa ligne de consultation en tête du journal.
    const { body } = await get('?page=2');
    expect(body.total).toBe(61);
    expect(body.actions).toHaveLength(11);
    expect(body.actions.at(-1).cible).toBe('L00');
  });

  it('page au-delà de la fin : liste vide', async () => {
    const { status, body } = await get('?page=99');
    expect(status).toBe(200);
    expect(body.actions).toEqual([]);
  });
});