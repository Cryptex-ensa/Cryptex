import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('SECURITY - Les filtres ne contournent pas les droits', () => {
  let admin; let outsider; let projectId; let otherProjectId;

  const newProject = async (owner) => (await request(app).post('/projects')
    .set('Authorization', owner.auth).send({ nom: `FSEC_${randomUUID()}` })).body.id;

  beforeAll(async () => {
    admin = await createActor('filtre-sec-admin');
    outsider = await createActor('filtre-sec-outsider');
    projectId = await newProject(admin);
    otherProjectId = await newProject(outsider);
  });

  afterAll(async () => {
    await cleanup([projectId, otherProjectId].filter(Boolean), [admin.id, outsider.id]);
    await prisma.$disconnect();
  });

  it('403 pour un non-membre, même avec des filtres', async () => {
    const response = await request(app).get(`/projects/${projectId}/audit`)
      .query({ type: 'CREATION_PROJET' }).set('Authorization', outsider.auth);
    expect(response.status).toBe(403);
    expect(response.body.actions).toBeUndefined();
  });

  it("filtrer sur l'auteur d'un autre projet ne montre rien de ce projet", async () => {
    const response = await request(app).get(`/projects/${projectId}/audit`)
      .query({ auteur: outsider.id, type: 'CREATION_PROJET' }).set('Authorization', admin.auth);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ actions: [], total: 0 });
  });
});