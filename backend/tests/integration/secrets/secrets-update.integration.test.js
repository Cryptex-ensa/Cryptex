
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
import {
  encryptSecret,
  decryptSecret,
} from '../../../src/services/encryption.js';

describe('INTEGRATION - Modifier un secret avec PostgreSQL', () => {
  let user;
  let project;
  let secret;
  let token;

  const OLD_VALUE = 'OldIntegrationSecret123!';
  const NEW_VALUE = 'NewIntegrationSecret456!';

  beforeAll(async () => {
    await prisma.$connect();

    user = await prisma.user.create({
      data: {
        nom: 'Update Integration User',
        email: `update-${randomUUID()}@example.com`,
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
        nom: `Update Project ${randomUUID()}`,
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
        ...encryptSecret(OLD_VALUE),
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
      await prisma.notification.deleteMany({
        where: { utilisateurId: user.id },
      });

      await prisma.user.delete({
        where: { id: user.id },
      });
    }

    await prisma.$disconnect();
  });

  it('modifie réellement la valeur du secret', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(response.status).toBe(200);

    const updatedSecret = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(decryptSecret(updatedSecret)).toBe(NEW_VALUE);
  });

  it('remplace réellement l ancien chiffrement', async () => {
    const before = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    await request(app)
      .put(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    const after = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(after.valeurChiffree).not.toBe(before.valeurChiffree);
    expect(after.iv).not.toBe(before.iv);
    expect(after.tag).not.toBe(before.tag);
  });

  it('met à jour réellement la date de modification', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(response.status).toBe(200);

    const updatedSecret = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(updatedSecret.dateModification).toBeInstanceOf(Date);
  });

  it('ne stocke jamais la nouvelle valeur en clair', async () => {
    await request(app)
      .put(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    const storedSecret = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(storedSecret.valeurChiffree).not.toBe(NEW_VALUE);
  });

  it('enregistre réellement la modification dans le journal', async () => {
    await request(app)
      .put(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        auteurId: user.id,
        type: 'MODIFICATION_SECRET',
        secretId: secret.id,
        resultat: 'REUSSI',
      },
    });

    expect(log).not.toBeNull();
    expect(log.cible).toBe('DATABASE_PASSWORD');
  });

  it('notifie réellement les membres du projet', async () => {
    await request(app)
      .put(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    const notification = await prisma.notification.findFirst({
      where: {
        utilisateurId: user.id,
        type: 'SECRET_MODIFIE',
      },
    });

    expect(notification).not.toBeNull();
    expect(notification.message).toContain('DATABASE_PASSWORD');
    expect(notification.message).not.toContain(NEW_VALUE);
  });
});
