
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
import { encryptSecret } from '../../../src/services/encryption.js';

describe('INTEGRATION - Révéler un secret avec PostgreSQL', () => {
  let user;
  let project;
  let secret;
  let token;

  const SECRET_VALUE = 'IntegrationSecret123!';

  beforeAll(async () => {
    await prisma.$connect();

    user = await prisma.user.create({
      data: {
        nom: 'Reveal Integration User',
        email: `reveal-${randomUUID()}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    token = jwt.sign(
      { id: user.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    project = await prisma.project.create({
      data: {
        nom: `Reveal Project ${randomUUID()}`,
        memberships: {
          create: {
            utilisateurId: user.id,
            role: 'ADMIN',
          },
        },
      },
    });

    secret = await prisma.secret.create({
      data: {
        projetId: project.id,
        nom: 'DATABASE_PASSWORD',
        environnement: 'DEV',
        ...encryptSecret(SECRET_VALUE),
      },
    });
  });

  afterAll(async () => {
    if (project) {
      await prisma.auditLog.deleteMany({
        where: { projetId: project.id },
      });

      await prisma.alert.deleteMany({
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
      await prisma.user.delete({
        where: { id: user.id },
      });
    }

    await prisma.$disconnect();
  });

  it('révèle la vraie valeur du secret stocké dans PostgreSQL', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.valeur).toBe(SECRET_VALUE);
  });

  it('conserve une valeur chiffrée dans PostgreSQL', async () => {
    const storedSecret = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(storedSecret.valeurChiffree).not.toBe(SECRET_VALUE);
    expect(storedSecret.iv).toBeDefined();
    expect(storedSecret.tag).toBeDefined();
  });

  it('enregistre réellement la révélation dans le journal', async () => {
    await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        auteurId: user.id,
        type: 'REVELATION_SECRET',
        secretId: secret.id,
        resultat: 'REUSSI',
      },
    });

    expect(log).not.toBeNull();
    expect(log.cible).toBe('DATABASE_PASSWORD');
    expect(log.environnement).toBe('DEV');
  });
});
