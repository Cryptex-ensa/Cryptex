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

describe('FUNCTIONAL - Changer un rôle', () => {
  const prefix = `func-role-${randomUUID()}`;
  const createdUserIds = [];
  const createdProjectIds = [];
  const users = {};

  const token = (label) => jwt.sign(
    { id: users[label].id },
    env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' },
  );

  async function createUser(label) {
    users[label] = await prisma.user.create({
      data: {
        nom: `Functional ${label}`,
        email: `${prefix}-${label}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });
    createdUserIds.push(users[label].id);
  }

  async function newProject(label, members = {}) {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token('alice')}`)
      .send({ nom: `${prefix}-${label}` });
    expect(response.status).toBe(201);
    createdProjectIds.push(response.body.id);

    for (const [key, role] of Object.entries(members)) {
      await prisma.membership.create({
        data: { utilisateurId: users[key].id, projetId: response.body.id, role },
      });
    }
    return response.body;
  }

  const changeRole = (projectId, caller, targetLabel, role) => request(app)
    .put(`/projects/${projectId}/members/${users[targetLabel].id}`)
    .set('Authorization', `Bearer ${token(caller)}`)
    .send({ role });

  const myRole = async (label, projectId) => {
    const response = await request(app)
      .get('/projects')
      .set('Authorization', `Bearer ${token(label)}`);
    return response.body.find((p) => p.id === projectId)?.role;
  };

  beforeAll(async () => {
    await prisma.$connect();
    await Promise.all(['alice', 'bob', 'carol'].map(createUser));
  });

  afterAll(async () => {
    if (createdProjectIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { projetId: { in: createdProjectIds } } });
      await prisma.membership.deleteMany({ where: { projetId: { in: createdProjectIds } } });
      await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
    }

    if (createdUserIds.length > 0) {
      await prisma.notification.deleteMany({ where: { utilisateurId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }

    await prisma.$disconnect();
  });

  it("scénario : l'Admin promeut un Lecteur en Développeur, puis en Admin, puis le rétrograde", async () => {
    const project = await newProject('parcours', { bob: 'LECTEUR' });

    expect(await myRole('bob', project.id)).toBe('LECTEUR');

    expect((await changeRole(project.id, 'alice', 'bob', 'DEVELOPPEUR')).status).toBe(200);
    expect(await myRole('bob', project.id)).toBe('DEVELOPPEUR');

    expect((await changeRole(project.id, 'alice', 'bob', 'ADMIN')).status).toBe(200);
    expect(await myRole('bob', project.id)).toBe('ADMIN');

    expect((await changeRole(project.id, 'alice', 'bob', 'LECTEUR')).status).toBe(200);
    expect(await myRole('bob', project.id)).toBe('LECTEUR');
  });

  it('cas non-Admin refusé : un Développeur et un Lecteur reçoivent 403', async () => {
    const project = await newProject('non-admin', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

    expect((await changeRole(project.id, 'bob', 'carol', 'ADMIN')).status).toBe(403);
    expect((await changeRole(project.id, 'carol', 'bob', 'LECTEUR')).status).toBe(403);

    expect(await myRole('carol', project.id)).toBe('LECTEUR');
    expect(await myRole('bob', project.id)).toBe('DEVELOPPEUR');
  });

  it('cas dernier Admin protégé : le seul Admin ne peut pas se rétrograder', async () => {
    const project = await newProject('dernier-admin', { bob: 'LECTEUR' });

    const response = await changeRole(project.id, 'alice', 'alice', 'LECTEUR');

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe('Un projet doit toujours avoir au moins un Admin.');
    expect(await myRole('alice', project.id)).toBe('ADMIN');
  });

  it('cas dernier Admin : après avoir nommé un second Admin, le premier peut partir', async () => {
    const project = await newProject('relais', { bob: 'DEVELOPPEUR' });

    expect((await changeRole(project.id, 'alice', 'alice', 'LECTEUR')).status).toBe(409);

    expect((await changeRole(project.id, 'alice', 'bob', 'ADMIN')).status).toBe(200);
    expect((await changeRole(project.id, 'alice', 'alice', 'LECTEUR')).status).toBe(200);

    expect(await myRole('alice', project.id)).toBe('LECTEUR');
    expect(await myRole('bob', project.id)).toBe('ADMIN');

    // Bob est maintenant le dernier Admin.
    expect((await changeRole(project.id, 'bob', 'bob', 'LECTEUR')).status).toBe(409);
  });

  it('refuse un rôle invalide et un corps incomplet', async () => {
    const project = await newProject('invalide', { bob: 'LECTEUR' });

    expect((await changeRole(project.id, 'alice', 'bob', 'PROPRIETAIRE')).status).toBe(400);

    const empty = await request(app)
      .put(`/projects/${project.id}/members/${users.bob.id}`)
      .set('Authorization', `Bearer ${token('alice')}`)
      .send({});
    expect(empty.status).toBe(400);

    expect(await myRole('bob', project.id)).toBe('LECTEUR');
  });

  it("refuse de changer le rôle de quelqu'un qui n'est pas dans le projet", async () => {
    const project = await newProject('hors-projet');

    expect((await changeRole(project.id, 'alice', 'carol', 'LECTEUR')).status).toBe(404);
  });
});