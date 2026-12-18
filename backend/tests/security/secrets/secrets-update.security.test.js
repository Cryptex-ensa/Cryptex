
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
import { encryptSecret, decryptSecret } from '../../../src/services/encryption.js';

describe('SECURITY - Modifier un secret', () => {
  let admin;
  let developer;
  let reader;
  let outsider;

  let project;
  let privateProject;

  let adminToken;
  let developerToken;
  let readerToken;
  let outsiderToken;

  const createdUsers = [];
  const createdProjects = [];

  let devSecret;
  let prodSecret;

  function createToken(userId) {
    return jwt.sign(
      { id: userId },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
  }

  async function createUser(role) {
    const user = await prisma.user.create({
      data: {
        nom: `Update Security ${role}`,
        email: `update-${role}-${randomUUID()}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    createdUsers.push(user.id);
    return user;
  }

  beforeAll(async () => {
    await prisma.$connect();

    admin = await createUser('ADMIN');
    developer = await createUser('DEVELOPER');
    reader = await createUser('READER');
    outsider = await createUser('OUTSIDER');

    adminToken = createToken(admin.id);
    developerToken = createToken(developer.id);
    readerToken = createToken(reader.id);
    outsiderToken = createToken(outsider.id);

    project = await prisma.project.create({
      data: {
        nom: `Update Security Project ${randomUUID()}`,
        memberships: {
          create: [
            { utilisateurId: admin.id, role: 'ADMIN' },
            { utilisateurId: developer.id, role: 'DEVELOPPEUR' },
            { utilisateurId: reader.id, role: 'LECTEUR' },
          ],
        },
      },
    });

    createdProjects.push(project.id);

    privateProject = await prisma.project.create({
      data: {
        nom: `Private Update Project ${randomUUID()}`,
        memberships: {
          create: {
            utilisateurId: outsider.id,
            role: 'ADMIN',
          },
        },
      },
    });

    createdProjects.push(privateProject.id);

    devSecret = await prisma.secret.create({
      data: {
        projetId: project.id,
        nom: 'UPDATE_DEV_SECRET',
        environnement: 'DEV',
        ...encryptSecret('OldDevSecret123!'),
      },
    });

    prodSecret = await prisma.secret.create({
      data: {
        projetId: project.id,
        nom: 'UPDATE_PROD_SECRET',
        environnement: 'PROD',
        ...encryptSecret('OldProdSecret123!'),
      },
    });
  });

  afterAll(async () => {
    if (createdProjects.length) {
      await prisma.auditLog.deleteMany({
        where: { projetId: { in: createdProjects } },
      });

      await prisma.alert.deleteMany({
        where: { projetId: { in: createdProjects } },
      });

      await prisma.secret.deleteMany({
        where: { projetId: { in: createdProjects } },
      });

      await prisma.membership.deleteMany({
        where: { projetId: { in: createdProjects } },
      });

      await prisma.project.deleteMany({
        where: { id: { in: createdProjects } },
      });
    }

    if (createdUsers.length) {
      await prisma.notification.deleteMany({
        where: { utilisateurId: { in: createdUsers } },
      });

      await prisma.user.deleteMany({
        where: { id: { in: createdUsers } },
      });
    }

    await prisma.$disconnect();
  });

  it('refuse une modification sans JWT', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${devSecret.id}`)
      .send({ valeur: 'HackedSecret123!' });

    expect(response.status).toBe(401);
  });

  it('refuse un JWT falsifié', async () => {
    const forgedToken = jwt.sign(
      { id: admin.id },
      'attacker-secret-that-is-not-the-real-key',
      { expiresIn: '1h' }
    );

    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${devSecret.id}`)
      .set('Authorization', `Bearer ${forgedToken}`)
      .send({ valeur: 'HackedSecret123!' });

    expect(response.status).toBe(401);
  });

  it('refuse au Lecteur de modifier un secret', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${devSecret.id}`)
      .set('Authorization', `Bearer ${readerToken}`)
      .send({ valeur: 'HackedSecret123!' });

    expect(response.status).toBe(403);
  });

  it('refuse au non-membre de modifier un secret', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${devSecret.id}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ valeur: 'HackedSecret123!' });

    expect(response.status).toBe(403);
  });

  it('autorise le Développeur à modifier un secret DEV', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${devSecret.id}`)
      .set('Authorization', `Bearer ${developerToken}`)
      .send({ valeur: 'NewDevSecret123!' });

    expect(response.status).toBe(200);

    const stored = await prisma.secret.findUnique({
      where: { id: devSecret.id },
    });

    expect(decryptSecret(stored)).toBe('NewDevSecret123!');
  });

  it('interdit au Développeur de modifier un secret PROD', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${prodSecret.id}`)
      .set('Authorization', `Bearer ${developerToken}`)
      .send({ valeur: 'HackedProdSecret123!' });

    expect(response.status).toBe(403);

    const stored = await prisma.secret.findUnique({
      where: { id: prodSecret.id },
    });

    expect(decryptSecret(stored)).toBe('OldProdSecret123!');
  });

  it('autorise l Admin à modifier un secret PROD', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${prodSecret.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ valeur: 'NewAdminProdSecret123!' });

    expect(response.status).toBe(200);
  });

  it('empêche la modification d un secret appartenant à un autre projet', async () => {
    const privateSecret = await prisma.secret.create({
      data: {
        projetId: privateProject.id,
        nom: 'PRIVATE_UPDATE_SECRET',
        environnement: 'DEV',
        ...encryptSecret('PrivateValue123!'),
      },
    });

    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${privateSecret.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ valeur: 'HackedValue123!' });

    expect(response.status).toBe(404);

    const stored = await prisma.secret.findUnique({
      where: { id: privateSecret.id },
    });

    expect(decryptSecret(stored)).toBe('PrivateValue123!');
  });

  it('ne divulgue pas la nouvelle valeur dans la réponse HTTP', async () => {
    const newValue = 'NeverExposeThis123!';

    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${devSecret.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ valeur: newValue });

    expect(response.status).toBe(200);
    expect(response.text).not.toContain(newValue);
  });

  it('ne divulgue pas la valeur dans les notifications', async () => {
    const newValue = 'NotificationSecret123!';

    await request(app)
      .put(`/projects/${project.id}/secrets/${devSecret.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ valeur: newValue });

    const notifications = await prisma.notification.findMany({
      where: {
        utilisateurId: {
          in: [admin.id, developer.id, reader.id],
        },
        type: 'SECRET_MODIFIE',
      },
    });

    expect(JSON.stringify(notifications)).not.toContain(newValue);
  });
});
