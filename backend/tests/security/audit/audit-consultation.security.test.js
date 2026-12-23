import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('SECURITY - Consultation du journal', () => {
  let admin; let dev; let reader; let outsider; let projectId; let otherProjectId;
  const url = () => `/projects/${projectId}/audit`;

  const newProject = async (owner) => (await request(app).post('/projects')
    .set('Authorization', owner.auth).send({ nom: `SECRET_${randomUUID()}` })).body.id;

  beforeAll(async () => {
    [admin, dev, reader, outsider] = await Promise.all(
      ['c-admin', 'c-dev', 'c-reader', 'c-outsider'].map(createActor),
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
    await cleanup(
      [projectId, otherProjectId].filter(Boolean),
      [admin, dev, reader, outsider].map((u) => u.id),
    );
    await prisma.$disconnect();
  });

  it('401 sans jeton', async () => {
    expect((await request(app).get(url())).status).toBe(401);
  });

  it.each([['DEVELOPPEUR', () => dev], ['LECTEUR', () => reader], ['non-membre', () => outsider]])(
    '403 pour %s, sans aucune donnée, et le refus est journalisé', async (_role, actor) => {
      const response = await request(app).get(url()).set('Authorization', actor().auth);
      expect(response.status).toBe(403);
      expect(response.body.actions).toBeUndefined();
      expect(await prisma.auditLog.count({
        where: { projetId: projectId, auteurId: actor().id, type: 'CONSULTATION_JOURNAL', resultat: 'REFUSE' },
      })).toBe(1);
    },
  );

  it("un ADMIN ne voit jamais les lignes d'un autre projet", async () => {
    const response = await request(app).get(url()).set('Authorization', admin.auth);
    const foreign = await prisma.auditLog.findMany({ where: { projetId: otherProjectId } });
    const ids = response.body.actions.map((a) => a.id);
    expect(foreign.length).toBeGreaterThan(0);
    for (const line of foreign) expect(ids).not.toContain(line.id);
  });

  it('403 sur le projet des autres', async () => {
    const response = await request(app).get(`/projects/${otherProjectId}/audit`)
      .set('Authorization', admin.auth);
    expect(response.status).toBe(403);
  });
});