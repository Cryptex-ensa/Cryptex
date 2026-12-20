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

describe('FUNCTIONAL - Quitter un projet', () => {
  const prefix = `func-leave-${randomUUID()}`;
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

  const leave = (projectId, label) => request(app)
    .post(`/projects/${projectId}/leave`)
    .set('Authorization', `Bearer ${token(label)}`);

  const changeRole = (projectId, caller, targetLabel, role) => request(app)
    .put(`/projects/${projectId}/members/${users[targetLabel].id}`)
    .set('Authorization', `Bearer ${token(caller)}`)
    .send({ role });

  const myProjectIds = async (label) => {
    const response = await request(app)
      .get('/projects')
      .set('Authorization', `Bearer ${token(label)}`);
    return response.body.map((p) => p.id);
  };

  const memberEmails = async (projectId, label = 'alice') => {
    const response = await request(app)
      .get(`/projects/${projectId}/members`)
      .set('Authorization', `Bearer ${token(label)}`);
    return response.body.members.map((m) => m.email);
  };

  beforeAll(async () => {
    await prisma.$connect();
    await Promise.all(['alice', 'bob', 'carol'].map(createUser));
  });

  afterAll(async () => {
    if (createdProjectIds.length > 0) {
      await prisma.alert.deleteMany({ where: { projetId: { in: createdProjectIds } } });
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

  it('cas départ membre normal : un Développeur et un Lecteur quittent, le projet disparaît de leur liste', async () => {
    const project = await newProject('normal', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

    expect(await myProjectIds('bob')).toContain(project.id);
    expect(await myProjectIds('carol')).toContain(project.id);

    expect((await leave(project.id, 'bob')).status).toBe(204);
    expect((await leave(project.id, 'carol')).status).toBe(204);

    expect(await myProjectIds('bob')).not.toContain(project.id);
    expect(await myProjectIds('carol')).not.toContain(project.id);
    expect(await memberEmails(project.id)).toEqual([users.alice.email]);
  });

  it('cas départ unique Admin refusé : message clair et le projet reste accessible', async () => {
    const project = await newProject('unique-admin', { bob: 'DEVELOPPEUR' });

    const response = await leave(project.id, 'alice');

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe('Nommez un autre Admin avant de quitter le projet.');
    expect(await myProjectIds('alice')).toContain(project.id);
    expect(await memberEmails(project.id)).toHaveLength(2);
  });

  it("scénario complet : l'Admin nomme un successeur, puis il peut partir", async () => {
    const project = await newProject('transfert', { bob: 'DEVELOPPEUR' });

    expect((await leave(project.id, 'alice')).status).toBe(409);

    expect((await changeRole(project.id, 'alice', 'bob', 'ADMIN')).status).toBe(200);
    expect((await leave(project.id, 'alice')).status).toBe(204);

    expect(await myProjectIds('alice')).not.toContain(project.id);
    expect(await memberEmails(project.id, 'bob')).toEqual([users.bob.email]);

    // Bob est maintenant le dernier Admin : il ne peut pas partir à son tour.
    expect((await leave(project.id, 'bob')).status).toBe(409);
  });

  it('cas limite : le seul membre du projet ne peut pas le quitter', async () => {
    const project = await newProject('seul');

    const response = await leave(project.id, 'alice');

    expect(response.status).toBe(409);
    expect(await myProjectIds('alice')).toContain(project.id);
  });

  it("quelqu'un qui n'est pas dans le projet ne peut pas « le quitter »", async () => {
    const project = await newProject('non-membre');

    expect((await leave(project.id, 'carol')).status).toBe(403);
  });

  it('après son départ, un membre ne peut plus rien faire dans le projet', async () => {
    const project = await newProject('plus-rien', { bob: 'DEVELOPPEUR' });

    await leave(project.id, 'bob');

    expect((await leave(project.id, 'bob')).status).toBe(403);
    const members = await request(app)
      .get(`/projects/${project.id}/members`)
      .set('Authorization', `Bearer ${token('bob')}`);
    expect(members.status).toBe(403);
  });

  it('refuse un identifiant de projet invalide', async () => {
    const response = await request(app)
      .post('/projects/pas-un-uuid/leave')
      .set('Authorization', `Bearer ${token('alice')}`);

    expect(response.status).toBe(400);
  });
});