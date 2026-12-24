import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('FUNCTIONAL - US-14 secrets modifiés récemment', () => {
  let admin; let reader; let projectId; let secretId; let firstDate;
  const base = () => `/projects/${projectId}/secrets`;
  const listAsReader = async () => (await request(app).get(base())
    .set('Authorization', reader.auth)).body.secrets[0];
  const modify = (valeur) => request(app).put(`${base()}/${secretId}`)
    .set('Authorization', admin.auth).send({ valeur });

  beforeAll(async () => {
    admin = await createActor('us14-admin');
    reader = await createActor('us14-reader');
    const project = await request(app).post('/projects').set('Authorization', admin.auth)
      .send({ nom: `US14_${randomUUID()}` });
    projectId = project.body.id;
    await prisma.membership.create({
      data: { projetId: projectId, utilisateurId: reader.id, role: 'LECTEUR' },
    });
    const secret = await request(app).post(base()).set('Authorization', admin.auth)
      .send({ nom: 'API_KEY', valeur: 'v1', env: 'DEV' });
    secretId = secret.body.id;
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id, reader.id]);
    await prisma.$disconnect();
  });

  it("un secret qui vient d'être créé n'est pas marqué modifié", async () => {
    expect(await listAsReader()).not.toHaveProperty('modifieLe');
  });

  it('après modification, le LECTEUR voit la date mais jamais la valeur', async () => {
    expect((await modify('v2-privee')).status).toBe(200);
    const secret = await listAsReader();
    expect(Object.keys(secret).sort()).toEqual(['id', 'modifieLe', 'nom']);
    expect(JSON.stringify(secret)).not.toContain('v2-privee');
    firstDate = secret.modifieLe;
  });

  it('une nouvelle modification met la date à jour', async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    await modify('v3');
    const secret = await listAsReader();
    expect(Date.parse(secret.modifieLe)).toBeGreaterThan(Date.parse(firstDate));
  });
});