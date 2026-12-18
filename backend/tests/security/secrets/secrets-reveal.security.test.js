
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

describe('SECURITY - Révéler un secret', () => {
  let admin;
  let developer;
  let reader;
  let outsider;

  let project;
  let privateProject;
  let secret;
  let privateSecret;

  let adminToken;
  let developerToken;
  let readerToken;
  let outsiderToken;

  const createdUsers = [];
  const createdProjects = [];

  const SECRET_VALUE = 'SecuritySecret123!';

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
        nom: `Reveal Security ${role}`,
        email: `reveal-${role}-${randomUUID()}@example.com`,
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
        nom: `Reveal Security Project ${randomUUID()}`,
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

    secret = await prisma.secret.create({
      data: {
        projetId: project.id,
        nom: 'SECURITY_DATABASE_PASSWORD',
        environnement: 'PROD',
        ...encryptSecret(SECRET_VALUE),
      },
    });

    privateProject = await prisma.project.create({
      data: {
        nom: `Private Reveal Project ${randomUUID()}`,
        memberships: {
          create: {
            utilisateurId: outsider.id,
            role: 'ADMIN',
          },
        },
      },
    });

    createdProjects.push(privateProject.id);

    privateSecret = await prisma.secret.create({
      data: {
        projetId: privateProject.id,
        nom: 'PRIVATE_SECRET',
        environnement: 'DEV',
        ...encryptSecret('PrivateSecret123!'),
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
      await prisma.user.deleteMany({
        where: { id: { in: createdUsers } },
      });
    }

    await prisma.$disconnect();
  });

  it('refuse une révélation sans JWT', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`);

    expect(response.status).toBe(401);
  });

  it('refuse un JWT falsifié', async () => {
    const forgedToken = jwt.sign(
      { id: admin.id },
      'attacker-secret-that-is-not-the-real-key',
      { expiresIn: '1h' }
    );

    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${forgedToken}`);

    expect(response.status).toBe(401);
  });

  it('refuse au Lecteur de révéler un secret PROD', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${readerToken}`);

    expect(response.status).toBe(403);
  });

  it('autorise le Développeur à révéler un secret PROD', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${developerToken}`);

    expect(response.status).toBe(200);
    expect(response.body.valeur).toBe(SECRET_VALUE);
  });

  it('refuse à un non-membre de révéler un secret', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${outsiderToken}`);

    expect(response.status).toBe(403);
  });

  it('empêche un utilisateur de révéler un secret appartenant à un autre projet', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${privateSecret.id}/reveal`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(404);
    expect(response.text).not.toContain('PrivateSecret123!');
  });

  it('ne divulgue pas la valeur du secret dans les erreurs', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${privateSecret.id}/reveal`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(response.status).toBe(404);
    expect(response.text).not.toContain(SECRET_VALUE);
  });

  it('enregistre les tentatives de révélation refusées', async () => {
    await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${readerToken}`);

    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        auteurId: reader.id,
        type: 'REVELATION_SECRET',
        secretId: secret.id,
        resultat: 'REFUSE',
      },
    });

    expect(log).not.toBeNull();
  });

  it('ne divulgue jamais la valeur dans le journal d audit', async () => {
    await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${readerToken}`);

    const logs = await prisma.auditLog.findMany({
      where: { projetId: project.id },
    });

    expect(JSON.stringify(logs)).not.toContain(SECRET_VALUE);
  });
});
