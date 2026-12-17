
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
} from 'vitest';

import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { app } from '../../../src/app.js';
import { env } from '../../../src/config/env.js';
import { prisma } from '../../../src/services/prisma.js';

describe('INTEGRATION - Création des secrets avec PostgreSQL', () => {
  let user;
  let project;
  let token;

  const createdSecretIds = [];
  const prefix = `INTEGRATION_${randomUUID()}`;

  beforeAll(async () => {
    await prisma.$connect();

    user = await prisma.user.create({
      data: {
        nom: 'Integration Secret User',
        email: `${prefix}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    token = jwt.sign(
      { id: user.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ nom: prefix });

    expect(response.status).toBe(201);
    project = response.body;
  });

  afterAll(async () => {
    if (project) {
      await prisma.auditLog.deleteMany({
        where: { projetId: project.id },
      });

      await prisma.secret.deleteMany({
        where: { projetId: project.id },
      });

      await prisma.membership.deleteMany({
        where: { projetId: project.id },
      });

      await prisma.project.deleteMany({
        where: { id: project.id },
      });
    }

    if (user) {
      await prisma.user.deleteMany({
        where: { id: user.id },
      });
    }

    await prisma.$disconnect();
  });

  it('persiste réellement un secret dans PostgreSQL', async () => {
    const value = `PASSWORD_${randomUUID()}`;

    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: `${prefix}_DB`,
        valeur: value,
        env: 'DEV',
      });

    expect(response.status).toBe(201);

    const stored = await prisma.secret.findUnique({
      where: { id: response.body.id },
    });

    expect(stored).not.toBeNull();
    expect(stored.nom).toBe(`${prefix}_DB`);
    expect(stored.environnement).toBe('DEV');
    expect(stored.valeurChiffree).not.toBe(value);
    expect(stored.iv).toBeTruthy();
    expect(stored.tag).toBeTruthy();
  });

  it('enregistre le journal dans la même opération métier', async () => {
    const name = `${prefix}_AUDIT`;

    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: name,
        valeur: 'PRIVATE_VALUE',
        env: 'TEST',
      });

    expect(response.status).toBe(201);

    const logs = await prisma.auditLog.findMany({
      where: {
        projetId: project.id,
        cible: name,
        type: 'AJOUT_SECRET',
      },
    });

    expect(logs).toHaveLength(1);
    expect(logs[0].auteurId).toBe(user.id);
    expect(logs[0].resultat).toBe('REUSSI');
    expect(logs[0].detail ?? '').not.toContain('PRIVATE_VALUE');
  });

  it('ne crée pas de deuxième enregistrement en cas de doublon', async () => {
    const name = `${prefix}_DUPLICATE`;

    const first = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: name,
        valeur: 'VALUE_ONE',
        env: 'DEV',
      });

    expect(first.status).toBe(201);

    const second = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: name,
        valeur: 'VALUE_TWO',
        env: 'DEV',
      });

    expect(second.status).toBe(409);

    const count = await prisma.secret.count({
      where: {
        projetId: project.id,
        nom: name,
        environnement: 'DEV',
      },
    });

    expect(count).toBe(1);
  });

  it('enregistre le même nom dans deux environnements différents', async () => {
    const name = `${prefix}_MULTI_ENV`;

    const dev = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: name,
        valeur: 'DEV_VALUE',
        env: 'DEV',
      });

    const test = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: name,
        valeur: 'TEST_VALUE',
        env: 'TEST',
      });

    expect(dev.status).toBe(201);
    expect(test.status).toBe(201);

    const count = await prisma.secret.count({
      where: {
        projetId: project.id,
        nom: name,
      },
    });

    expect(count).toBe(2);
  });
});
