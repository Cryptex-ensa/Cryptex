import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('FUNCTIONAL - Filtres invalides du journal', () => {
  let admin; let projectId;

  beforeAll(async () => {
    admin = await createActor('filtre-400');
    const project = await request(app).post('/projects').set('Authorization', admin.auth)
      .send({ nom: `FILTRE400_${randomUUID()}` });
    projectId = project.body.id;
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id]);
    await prisma.$disconnect();
  });

  it.each([
    '?type=INCONNU',
    '?auteur=abc',
    '?env=prod',
    '?resultat=OK',
    '?du=11/01/2026',
    '?du=2026-02-30',
    '?du=2026-01-12&au=2026-01-11',
    '?type=',
    '?type=AJOUT_SECRET&type=AJOUT_MEMBRE',
  ])('répond 400 pour %s', async (query) => {
    const response = await request(app).get(`/projects/${projectId}/audit${query}`)
      .set('Authorization', admin.auth);
    expect(response.status).toBe(400);
  });
});