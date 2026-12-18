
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

describe('SECURITY - Supprimer un secret', () => {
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
  const createdSecrets = [];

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
        nom: `Delete Security ${role}`,
        email: `delete-${role}-${randomUUID()}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    createdUsers.push(user.id);
    return user;
  }

  async function createSecret(projectId, name, environment) {
    const secret = await prisma.secret.create({
      data: {
        projetId: projectId,
        nom: name,
        environnement: environment,
        ...encryptSecret('DeleteSecuritySecret123!'),
      },
    });

    createdSecrets.push(secret.id);
    return secret;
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
        nom: `Delete Security Project ${randomUUID()}`,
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
        nom: `Private Delete Project ${randomUUID()}`,
        memberships: {
          create: {
            utilisateurId: outsider.id,
            role: 'ADMIN',
          },
        },
      },
    });

    createdProjects.push(privateProject.id);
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
        where: { id: { in: createdSecrets } },
      });

      await prisma.membership.deleteMany({
        where: { projetId: { in: createdProjects } },
      });

      await prisma.project.deleteMany({
        where: { id: { in: createdProjects } },
      });
    }

    if (createdUsers.length) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUsers } },
      });
    }

    await prisma.$disconnect();
  });

  it('refuse une suppression sans JWT', async () => {
    const secret = await createSecret(
      project.id,
      `NO_TOKEN_${randomUUID()}`,
      'DEV'
    );

    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`);

    expect(response.status).toBe(401);
  });

  it('refuse un JWT falsifié', async () => {
    const secret = await createSecret(
      project.id,
      `FORGED_${randomUUID()}`,
      'DEV'
    );

    const forgedToken = jwt.sign(
      { id: admin.id },
      'attacker-secret-that-is-not-the-real-key',
      { expiresIn: '1h' }
    );

    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${forgedToken}`);

    expect(response.status).toBe(401);
  });

  it('refuse au Lecteur de supprimer un secret', async () => {
    const secret = await createSecret(
      project.id,
      `READER_${randomUUID()}`,
      'DEV'
    );

    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${readerToken}`);

    expect(response.status).toBe(403);

    const stored = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(stored).not.toBeNull();
  });

  it('refuse à un non-membre de supprimer un secret', async () => {
    const secret = await createSecret(
      project.id,
      `OUTSIDER_${randomUUID()}`,
      'DEV'
    );

    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${outsiderToken}`);

    expect(response.status).toBe(403);
  });

  it('interdit au Développeur de supprimer un secret PROD', async () => {
    const secret = await createSecret(
      project.id,
      `DEV_PROD_${randomUUID()}`,
      'PROD'
    );

    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${developerToken}`);

    expect(response.status).toBe(403);

    const stored = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(stored).not.toBeNull();
  });

  it('autorise le Développeur à supprimer un secret DEV', async () => {
    const secret = await createSecret(
      project.id,
      `DEV_ALLOWED_${randomUUID()}`,
      'DEV'
    );

    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${developerToken}`);

    expect(response.status).toBe(204);

    const stored = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(stored).toBeNull();
  });

  it('autorise l Admin à supprimer un secret PROD', async () => {
    const secret = await createSecret(
      project.id,
      `ADMIN_PROD_${randomUUID()}`,
      'PROD'
    );

    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(204);
  });

  it('empêche de supprimer un secret appartenant à un autre projet', async () => {
    const privateSecret = await createSecret(
      privateProject.id,
      `PRIVATE_${randomUUID()}`,
      'DEV'
    );

    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${privateSecret.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(404);

    const stored = await prisma.secret.findUnique({
      where: { id: privateSecret.id },
    });

    expect(stored).not.toBeNull();
  });

  it('enregistre les suppressions refusées dans le journal', async () => {
    const secret = await createSecret(
      project.id,
      `AUDIT_${randomUUID()}`,
      'DEV'
    );

    await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${readerToken}`);

    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        auteurId: reader.id,
        type: 'SUPPRESSION_SECRET',
        secretId: secret.id,
        resultat: 'REFUSE',
      },
    });

    expect(log).not.toBeNull();
  });
});
