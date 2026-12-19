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

describe('FUNCTIONAL - Ajouter un membre', () => {
  const prefix = `func-member-${randomUUID()}`;
  const createdUserIds = [];
  const createdProjectIds = [];

  const users = {};
  const tokens = {};

  const token = (userId) => jwt.sign(
    { id: userId },
    env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' },
  );

  async function createUser(label) {
    const user = await prisma.user.create({
      data: {
        nom: `Functional ${label}`,
        email: `${prefix}-${label}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });
    createdUserIds.push(user.id);
    users[label] = user;
    tokens[label] = token(user.id);
  }

  async function createProject(label, nom) {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${tokens[label]}`)
      .send({ nom });
    expect(response.status).toBe(201);
    createdProjectIds.push(response.body.id);
    return response.body;
  }

  const addMember = (projectId, label, body) => request(app)
    .post(`/projects/${projectId}/members`)
    .set('Authorization', `Bearer ${tokens[label]}`)
    .send(body);

  const myProjects = (label) => request(app)
    .get('/projects')
    .set('Authorization', `Bearer ${tokens[label]}`);

  beforeAll(async () => {
    await prisma.$connect();
    await Promise.all(['alice', 'bob', 'carol', 'dave'].map(createUser));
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

  it("scénario complet : l'Admin ajoute un Développeur, qui ne peut pas ajouter à son tour", async () => {
    const project = await createProject('alice', `${prefix}-scenario-1`);

    // Avant l'ajout, Bob ne voit pas le projet (RG-11).
    const before = await myProjects('bob');
    expect(before.body.map((p) => p.id)).not.toContain(project.id);

    const added = await addMember(project.id, 'alice', {
      email: users.bob.email,
      role: 'DEVELOPPEUR',
    });
    expect(added.status).toBe(201);
    expect(added.body.role).toBe('DEVELOPPEUR');

    // Après l'ajout, Bob voit le projet avec son rôle (RG-14).
    const after = await myProjects('bob');
    expect(after.body).toContainEqual({ id: project.id, nom: project.nom, role: 'DEVELOPPEUR' });

    // Bob (Développeur) ne peut pas ajouter Carol.
    const denied = await addMember(project.id, 'bob', {
      email: users.carol.email,
      role: 'LECTEUR',
    });
    expect(denied.status).toBe(403);

    const carolProjects = await myProjects('carol');
    expect(carolProjects.body.map((p) => p.id)).not.toContain(project.id);
  });

  it('un membre ajouté comme Admin peut à son tour ajouter un membre', async () => {
    const project = await createProject('alice', `${prefix}-scenario-2`);

    expect((await addMember(project.id, 'alice', {
      email: users.bob.email,
      role: 'ADMIN',
    })).status).toBe(201);

    const response = await addMember(project.id, 'bob', {
      email: users.carol.email,
      role: 'LECTEUR',
    });

    expect(response.status).toBe(201);
    expect(response.body.email).toBe(users.carol.email);
  });

  it('un Lecteur ne peut pas ajouter de membre', async () => {
    const project = await createProject('alice', `${prefix}-scenario-3`);

    await addMember(project.id, 'alice', { email: users.bob.email, role: 'LECTEUR' });

    const response = await addMember(project.id, 'bob', {
      email: users.carol.email,
      role: 'LECTEUR',
    });

    expect(response.status).toBe(403);
  });

  it('une même personne peut avoir des rôles différents dans deux projets (RG-08)', async () => {
    const first = await createProject('alice', `${prefix}-roles-1`);
    const second = await createProject('alice', `${prefix}-roles-2`);

    expect((await addMember(first.id, 'alice', { email: users.dave.email, role: 'ADMIN' })).status).toBe(201);
    expect((await addMember(second.id, 'alice', { email: users.dave.email, role: 'LECTEUR' })).status).toBe(201);

    const response = await myProjects('dave');
    const roleOf = (id) => response.body.find((p) => p.id === id)?.role;

    expect(roleOf(first.id)).toBe('ADMIN');
    expect(roleOf(second.id)).toBe('LECTEUR');
  });

  it('cas e-mail inexistant : message clair et aucune adhésion', async () => {
    const project = await createProject('alice', `${prefix}-inconnu`);

    const response = await addMember(project.id, 'alice', {
      email: `${prefix}-personne@example.com`,
      role: 'LECTEUR',
    });

    expect(response.status).toBe(404);
    expect(response.body.error.message).toBe('Aucun compte avec cet e-mail.');
  });

  it('cas rôle invalide : 400 et aucune adhésion', async () => {
    const project = await createProject('alice', `${prefix}-role-invalide`);

    const response = await addMember(project.id, 'alice', {
      email: users.bob.email,
      role: 'PROPRIETAIRE',
    });

    expect(response.status).toBe(400);

    const bobProjects = await myProjects('bob');
    expect(bobProjects.body.map((p) => p.id)).not.toContain(project.id);
  });

  it('refuse un corps incomplet', async () => {
    const project = await createProject('alice', `${prefix}-incomplet`);

    expect((await addMember(project.id, 'alice', {})).status).toBe(400);
    expect((await addMember(project.id, 'alice', { email: users.bob.email })).status).toBe(400);
    expect((await addMember(project.id, 'alice', { role: 'LECTEUR' })).status).toBe(400);
  });
    it('cas déjà membre : le deuxième ajout est refusé et le rôle ne change pas', async () => {
    const project = await createProject('alice', `${prefix}-deja-membre`);

    const first = await addMember(project.id, 'alice', { email: users.carol.email, role: 'LECTEUR' });
    expect(first.status).toBe(201);

    const second = await addMember(project.id, 'alice', { email: users.carol.email, role: 'ADMIN' });
    expect(second.status).toBe(409);
    expect(second.body.error.message).toBe('Cet utilisateur est déjà membre du projet.');

    const carolProjects = await myProjects('carol');
    expect(carolProjects.body.find((p) => p.id === project.id).role).toBe('LECTEUR');
  });

  it("le créateur du projet (déjà Admin) ne peut pas s'ajouter lui-même", async () => {
    const project = await createProject('alice', `${prefix}-auto-ajout`);

    const response = await addMember(project.id, 'alice', { email: users.alice.email, role: 'LECTEUR' });

    expect(response.status).toBe(409);

    const aliceProjects = await myProjects('alice');
    expect(aliceProjects.body.find((p) => p.id === project.id).role).toBe('ADMIN');
  });
});