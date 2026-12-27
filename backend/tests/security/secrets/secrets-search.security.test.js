import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('SECURITY - La recherche ne porte jamais sur les valeurs (RG-25)', () => {
  let admin; let projectId;
  const value = `VALEUR_${randomUUID()}`;
  const search = (q) => request(app).get(`/projects/${projectId}/secrets`)
    .query({ q }).set('Authorization', admin.auth);

  beforeAll(async () => {
    admin = await createActor('search-sec');
    const project = await request(app).post('/projects').set('Authorization', admin.auth)
      .send({ nom: `SEARCHSEC_${randomUUID()}` });
    projectId = project.body.id;
    await request(app).post(`/projects/${projectId}/secrets`).set('Authorization', admin.auth)
      .send({ nom: 'TOKEN', valeur: value, env: 'DEV' });
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id]);
    await prisma.$disconnect();
  });

  it('chercher une valeur ne trouve rien', async () => {
    const response = await search(value);
    expect(response.status).toBe(200);
    expect(response.body.secrets).toEqual([]);
  });

  it('un résultat ne contient que le nom et l’identifiant', async () => {
    const response = await search('tok');
    expect(response.body.secrets).toEqual([{ id: expect.any(String), nom: 'TOKEN' }]);
    expect(response.text).not.toContain(value);
  });
});