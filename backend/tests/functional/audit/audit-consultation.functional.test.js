import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('FUNCTIONAL - GET /projects/:id/audit', () => {
  let admin; let projectId;
  const get = (query = '') => request(app)
    .get(`/projects/${projectId}/audit${query}`).set('Authorization', admin.auth);

  beforeAll(async () => {
    admin = await createActor('consult-admin');
    const project = await request(app).post('/projects').set('Authorization', admin.auth)
      .send({ nom: `CONSULT_${randomUUID()}` });
    projectId = project.body.id;
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id]);
    await prisma.$disconnect();
  });

  it('un ADMIN reçoit les lignes avec tous les champs attendus', async () => {
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.body.total).toBe(1);
    expect(response.body.actions[0]).toEqual({
      id: expect.any(String),
      type: 'CREATION_PROJET',
      cible: expect.any(String),
      environnement: null,
      detail: null,
      resultat: 'REUSSI',
      dateHeure: expect.any(String),
      auteur: { id: admin.id, nom: admin.nom, email: admin.email },
    });
  });

  it('la consultation est elle-même enregistrée', async () => {
    const response = await get();
    expect(response.body.actions[0]).toMatchObject({ type: 'CONSULTATION_JOURNAL', resultat: 'REUSSI' });
  });

  it.each(['?page=0', '?page=abc', '?limite=0', '?limite=51', '?inconnu=1'])(
    'répond 400 pour %s', async (query) => {
      expect((await get(query)).status).toBe(400);
    },
  );
});