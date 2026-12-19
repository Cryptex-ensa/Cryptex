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

describe('FUNCTIONAL - Mettre à jour la liste des membres', () => {
  const prefix = `func-list-${randomUUID()}`;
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

  const list = (projectId, label) => request(app)
    .get(`/projects/${projectId}/members`)
    .set('Authorization', `Bearer ${token(label)}`);

  const add = (projectId, label, body) => request(app)
    .post(`/projects/${projectId}/members`)
    .set('Authorization', `Bearer ${token(label)}`)
    .send(body);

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
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }

    await prisma.$disconnect();
  });

  it('la liste grandit à chaque ajout valide et ne bouge pas après une erreur', async () => {
    const created = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token('alice')}`)
      .send({ nom: `${prefix}-projet` });
    expect(created.status).toBe(201);
    const projectId = created.body.id;
    createdProjectIds.push(projectId);

    expect((await list(projectId, 'alice')).body.members).toHaveLength(1);

    expect((await add(projectId, 'alice', { email: users.bob.email, role: 'DEVELOPPEUR' })).status).toBe(201);
    expect((await list(projectId, 'alice')).body.members).toHaveLength(2);

    // Trois erreurs : e-mail inexistant, déjà membre, rôle invalide.
    expect((await add(projectId, 'alice', { email: `${prefix}-x@example.com`, role: 'LECTEUR' })).status).toBe(404);
    expect((await add(projectId, 'alice', { email: users.bob.email, role: 'LECTEUR' })).status).toBe(409);
    expect((await add(projectId, 'alice', { email: users.carol.email, role: 'CHEF' })).status).toBe(400);

    const final = await list(projectId, 'alice');
    expect(final.body.members.map((m) => m.email)).toEqual([users.alice.email, users.bob.email]);
    expect(final.body.members.map((m) => m.role)).toEqual(['ADMIN', 'DEVELOPPEUR']);
  });

  it("un membre ajouté peut ensuite consulter la liste, un non-membre non", async () => {
    const created = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token('alice')}`)
      .send({ nom: `${prefix}-projet-2` });
    const projectId = created.body.id;
    createdProjectIds.push(projectId);

    expect((await list(projectId, 'bob')).status).toBe(403);

    await add(projectId, 'alice', { email: users.bob.email, role: 'LECTEUR' });

    const afterAdd = await list(projectId, 'bob');
    expect(afterAdd.status).toBe(200);
    expect(afterAdd.body.role).toBe('LECTEUR');

    expect((await list(projectId, 'carol')).status).toBe(403);
  });
});