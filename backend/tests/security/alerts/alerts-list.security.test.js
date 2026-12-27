import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('SECURITY - Alertes après un départ (CRY-28)', () => {
  let admin; let dev; let reader; let outsider; let projectId; let otherProjectId;
  const url = (id = projectId) => `/projects/${id}/alertes`;

  const newProject = async (owner) => (await request(app).post('/projects')
    .set('Authorization', owner.auth).send({ nom: `ALERT_SEC_${randomUUID()}` })).body.id;

  beforeAll(async () => {
    [admin, dev, reader, outsider] = await Promise.all(
      ['as-admin', 'as-dev', 'as-reader', 'as-outsider'].map(createActor),
    );
    projectId = await newProject(admin);
    otherProjectId = await newProject(outsider);
    await prisma.membership.createMany({
      data: [
        { projetId: projectId, utilisateurId: dev.id, role: 'DEVELOPPEUR' },
        { projetId: projectId, utilisateurId: reader.id, role: 'LECTEUR' },
      ],
    });
  });

  afterAll(async () => {
    await cleanup([projectId, otherProjectId].filter(Boolean), [admin, dev, reader, outsider].map((u) => u.id));
    await prisma.$disconnect();
  });

  it('401 sans jeton ou avec un jeton invalide', async () => {
    expect((await request(app).get(url())).status).toBe(401);
    expect((await request(app).get(url()).set('Authorization', 'Bearer faux')).status).toBe(401);
  });

  it('403 pour un DÉVELOPPEUR, un LECTEUR et un non-membre', async () => {
    for (const actor of [dev, reader, outsider]) {
      expect((await request(app).get(url()).set('Authorization', actor.auth)).status).toBe(403);
    }
  });

  it("un Admin ne lit pas les alertes d'un autre projet ; un projet inexistant répond aussi 403", async () => {
    expect((await request(app).get(url(otherProjectId)).set('Authorization', admin.auth)).status).toBe(403);
    expect((await request(app).get(url(randomUUID())).set('Authorization', admin.auth)).status).toBe(403);
  });

  it('400 pour un identifiant de projet invalide', async () => {
    expect((await request(app).get(url('pas-un-uuid')).set('Authorization', admin.auth)).status).toBe(400);
  });

  it('les alertes sont en lecture seule', async () => {
    for (const method of ['post', 'put', 'patch', 'delete']) {
      expect((await request(app)[method](url()).set('Authorization', admin.auth)).status).toBe(404);
    }
  });
});
