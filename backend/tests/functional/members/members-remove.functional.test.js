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

describe('FUNCTIONAL - Retirer un membre', () => {
  const prefix = `func-remove-${randomUUID()}`;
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

  const removeMember = (projectId, caller, targetLabel) => request(app)
    .delete(`/projects/${projectId}/members/${users[targetLabel].id}`)
    .set('Authorization', `Bearer ${token(caller)}`);

  const myProjectIds = async (label) => {
    const response = await request(app)
      .get('/projects')
      .set('Authorization', `Bearer ${token(label)}`);
    return response.body.map((p) => p.id);
  };

  const memberEmails = async (projectId) => {
    const response = await request(app)
      .get(`/projects/${projectId}/members`)
      .set('Authorization', `Bearer ${token('alice')}`);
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
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }

    await prisma.$disconnect();
  });

  it("scénario : l'Admin retire un Développeur, qui perd aussitôt le projet", async () => {
    const project = await newProject('parcours', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

    expect(await myProjectIds('bob')).toContain(project.id);
    expect(await memberEmails(project.id)).toContain(users.bob.email);

    const response = await removeMember(project.id, 'alice', 'bob');

    expect(response.status).toBe(204);
    expect(await myProjectIds('bob')).not.toContain(project.id);
    expect(await memberEmails(project.id)).not.toContain(users.bob.email);

    // Les autres membres ne sont pas touchés.
    expect(await myProjectIds('carol')).toContain(project.id);
  });

  it('cas non-Admin refusé : un Développeur et un Lecteur reçoivent 403', async () => {
    const project = await newProject('non-admin', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

    expect((await removeMember(project.id, 'bob', 'carol')).status).toBe(403);
    expect((await removeMember(project.id, 'carol', 'bob')).status).toBe(403);
    expect((await removeMember(project.id, 'bob', 'alice')).status).toBe(403);

    expect(await memberEmails(project.id)).toHaveLength(3);
  });

  it('cas limite : le seul membre ne peut pas quitter le projet', async () => {
    const project = await newProject('seul');

    const response = await removeMember(project.id, 'alice', 'alice');

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe('Un projet doit toujours avoir au moins un Admin.');
    expect(await myProjectIds('alice')).toContain(project.id);
  });

  it("cas limite : l'Admin peut retirer tous les autres membres mais pas lui-même", async () => {
    const project = await newProject('tous-retires', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

    expect((await removeMember(project.id, 'alice', 'bob')).status).toBe(204);
    expect((await removeMember(project.id, 'alice', 'carol')).status).toBe(204);
    expect(await memberEmails(project.id)).toEqual([users.alice.email]);

    expect((await removeMember(project.id, 'alice', 'alice')).status).toBe(409);
    expect(await myProjectIds('alice')).toContain(project.id);
  });

  it('cas limite : après avoir nommé un second Admin, le premier peut partir', async () => {
    const project = await newProject('relais', { bob: 'ADMIN' });

    expect((await removeMember(project.id, 'alice', 'alice')).status).toBe(204);
    expect(await myProjectIds('alice')).not.toContain(project.id);

    // Bob est désormais le dernier Admin.
    expect((await removeMember(project.id, 'bob', 'bob')).status).toBe(409);
  });

  it("refuse de retirer quelqu'un qui n'est pas dans le projet, et un second retrait", async () => {
    const project = await newProject('absent', { bob: 'LECTEUR' });

    expect((await removeMember(project.id, 'alice', 'carol')).status).toBe(404);

    expect((await removeMember(project.id, 'alice', 'bob')).status).toBe(204);
    expect((await removeMember(project.id, 'alice', 'bob')).status).toBe(404);
  });

  it('refuse des identifiants invalides', async () => {
    const project = await newProject('invalide');

    const badMember = await request(app)
      .delete(`/projects/${project.id}/members/pas-un-uuid`)
      .set('Authorization', `Bearer ${token('alice')}`);
    const badProject = await request(app)
      .delete(`/projects/pas-un-uuid/members/${users.bob.id}`)
      .set('Authorization', `Bearer ${token('alice')}`);

    expect(badMember.status).toBe(400);
    expect(badProject.status).toBe(400);
  });
});