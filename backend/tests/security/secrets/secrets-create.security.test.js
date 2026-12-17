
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

describe('SECURITY - Ajouter un secret', () => {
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

  function createToken(userId) {
    return jwt.sign(
      { id: userId },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
  }

  async function createUser(role, email) {
    const user = await prisma.user.create({
      data: {
        nom: `Security ${role}`,
        email: `${email}-${randomUUID()}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    createdUsers.push(user.id);

    return user;
  }

  async function addMember(userId, projectId, role) {
    await prisma.membership.create({
      data: {
        utilisateurId: userId,
        projetId: projectId,
        role,
      },
    });
  }

  beforeAll(async () => {
    await prisma.$connect();

    admin = await createUser('ADMIN', 'admin');
    developer = await createUser('DEV', 'developer');
    reader = await createUser('READER', 'reader');
    outsider = await createUser('OUTSIDER', 'outsider');

    adminToken = createToken(admin.id);
    developerToken = createToken(developer.id);
    readerToken = createToken(reader.id);
    outsiderToken = createToken(outsider.id);

    const created = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: `Security Project ${randomUUID()}` });

    expect(created.status).toBe(201);

    project = created.body;
    createdProjects.push(project.id);

    await addMember(developer.id, project.id, 'DEVELOPPEUR');
    await addMember(reader.id, project.id, 'LECTEUR');

    const privateResponse = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nom: `Private Project ${randomUUID()}` });

    expect(privateResponse.status).toBe(201);

    privateProject = privateResponse.body;
    createdProjects.push(privateProject.id);
  });

  afterAll(async () => {
    if (createdProjects.length) {
      await prisma.auditLog.deleteMany({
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

  it('refuse une requête sans JWT', async () => {
    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .send({
        nom: 'API_KEY',
        valeur: 'SECRET',
        env: 'DEV',
      });

    expect(response.status).toBe(401);
  });

  it('refuse un JWT falsifié', async () => {
    const forgedToken = jwt.sign(
      { id: admin.id },
      'attacker-secret-that-is-not-the-real-key',
      { expiresIn: '1h' }
    );

    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${forgedToken}`)
      .send({
        nom: 'API_KEY',
        valeur: 'SECRET',
        env: 'DEV',
      });

    expect(response.status).toBe(401);
  });

  it('refuse un utilisateur non membre du projet', async () => {
    const response = await request(app)
      .post(`/projects/${privateProject.id}/secrets`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({
        nom: 'API_KEY',
        valeur: 'SECRET',
        env: 'DEV',
      });

    expect(response.status).toBe(403);
  });

  it('refuse au Lecteur la création en DEV', async () => {
    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${readerToken}`)
      .send({
        nom: 'API_KEY',
        valeur: 'SECRET',
        env: 'DEV',
      });

    expect(response.status).toBe(403);
  });

  it('refuse au Développeur la création en PROD', async () => {
    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${developerToken}`)
      .send({
        nom: 'PROD_KEY',
        valeur: 'SECRET',
        env: 'PROD',
      });

    expect(response.status).toBe(403);
  });

  it('autorise le Développeur en TEST', async () => {
    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${developerToken}`)
      .send({
        nom: `TEST_KEY_${randomUUID()}`,
        valeur: 'SECRET',
        env: 'TEST',
      });

    expect(response.status).toBe(201);
  });

  it('autorise l Admin en PROD', async () => {
    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nom: `PROD_KEY_${randomUUID()}`,
        valeur: 'SECRET',
        env: 'PROD',
      });

    expect(response.status).toBe(201);
  });

  it('refuse les identifiants de projet mal formés', async () => {
    const response = await request(app)
      .post('/projects/invalid-id/secrets')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nom: 'API_KEY',
        valeur: 'SECRET',
        env: 'DEV',
      });

    expect(response.status).toBe(400);
  });

  it('refuse une tentative de mass assignment', async () => {
    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nom: 'API_KEY',
        valeur: 'SECRET',
        env: 'DEV',
        projetId: privateProject.id,
        role: 'ADMIN',
      });

    expect(response.status).toBe(400);
  });
});
