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

describe('INTEGRATION - Ajout de membres avec PostgreSQL', () => {
  const prefix = `int-member-${randomUUID()}`;
  const createdUserIds = [];
  const createdProjectIds = [];

  let admin;
  let developer;
  let target;
  let project;
  let adminToken;
  let developerToken;
  let targetToken;

  const token = (userId) => jwt.sign(
    { id: userId },
    env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' },
  );

  async function createUser(label) {
    const user = await prisma.user.create({
      data: {
        nom: `Integration ${label}`,
        email: `${prefix}-${label}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  async function createProject(bearer, nom) {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${bearer}`)
      .send({ nom });
    expect(response.status).toBe(201);
    createdProjectIds.push(response.body.id);
    return response.body;
  }

  const addMember = (projectId, bearer, body) => request(app)
    .post(`/projects/${projectId}/members`)
    .set('Authorization', `Bearer ${bearer}`)
    .send(body);

  beforeAll(async () => {
    await prisma.$connect();

    admin = await createUser('admin');
    developer = await createUser('developer');
    target = await createUser('target');

    adminToken = token(admin.id);
    developerToken = token(developer.id);
    targetToken = token(target.id);

    project = await createProject(adminToken, `${prefix}-projet`);

    await prisma.membership.create({
      data: { utilisateurId: developer.id, projetId: project.id, role: 'DEVELOPPEUR' },
    });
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

  it('persiste réellement le membre avec le rôle choisi', async () => {
    const response = await addMember(project.id, adminToken, {
      email: target.email,
      role: 'LECTEUR',
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: target.id,
      nom: target.nom,
      email: target.email,
      role: 'LECTEUR',
    });

    const membership = await prisma.membership.findUnique({
      where: { utilisateurId_projetId: { utilisateurId: target.id, projetId: project.id } },
    });

    expect(membership).not.toBeNull();
    expect(membership.role).toBe('LECTEUR');
  });

  it('le nouveau membre voit immédiatement le projet avec son rôle (US-09, critère 4)', async () => {
    const response = await request(app)
      .get('/projects')
      .set('Authorization', `Bearer ${targetToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toContainEqual({
      id: project.id,
      nom: project.nom,
      role: 'LECTEUR',
    });
  });

  it("écrit une ligne REUSSI dans le journal d'audit (RG-27)", async () => {
    const log = await prisma.auditLog.findFirst({
      where: { projetId: project.id, type: 'AJOUT_MEMBRE', resultat: 'REUSSI' },
    });

    expect(log).not.toBeNull();
    expect(log.auteurId).toBe(admin.id);
    expect(log.cible).toBe(target.email);
    expect(log.detail).toBe('Rôle : LECTEUR');
  });

  it("retrouve le compte même si l'e-mail est saisi avec des majuscules et des espaces", async () => {
    const other = await createUser('casse');

    const response = await addMember(project.id, adminToken, {
      email: `  ${other.email.toUpperCase()}  `,
      role: 'DEVELOPPEUR',
    });

    expect(response.status).toBe(201);
    expect(response.body.id).toBe(other.id);
  });

  it("refuse un e-mail sans compte (404) et ne crée aucune adhésion", async () => {
    const before = await prisma.membership.count({ where: { projetId: project.id } });

    const response = await addMember(project.id, adminToken, {
      email: `${prefix}-inconnu@example.com`,
      role: 'LECTEUR',
    });

    expect(response.status).toBe(404);
    expect(response.body.error.message).toBe('Aucun compte avec cet e-mail.');
    expect(await prisma.membership.count({ where: { projetId: project.id } })).toBe(before);
  });

  it('refuse un rôle invalide (400) sans écrire en base', async () => {
    const stranger = await createUser('role-invalide');

    const response = await addMember(project.id, adminToken, {
      email: stranger.email,
      role: 'SUPER_ADMIN',
    });

    expect(response.status).toBe(400);
    expect(await prisma.membership.count({
      where: { projetId: project.id, utilisateurId: stranger.id },
    })).toBe(0);
  });

  it('refuse un Développeur (403), journalise le refus et ne crée rien', async () => {
    const stranger = await createUser('refus-dev');

    const response = await addMember(project.id, developerToken, {
      email: stranger.email,
      role: 'LECTEUR',
    });

    expect(response.status).toBe(403);
    expect(await prisma.membership.count({
      where: { projetId: project.id, utilisateurId: stranger.id },
    })).toBe(0);

    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        auteurId: developer.id,
        type: 'AJOUT_MEMBRE',
        resultat: 'REFUSE',
      },
    });
    expect(log).not.toBeNull();
  });

  it("refuse (403) un projet qui n'existe pas", async () => {
    const response = await addMember(randomUUID(), adminToken, {
      email: target.email,
      role: 'LECTEUR',
    });

    expect(response.status).toBe(403);
  });
    it('refuse un membre déjà présent (409) sans changer son rôle ni créer de doublon', async () => {
    // `target` a été ajouté comme LECTEUR dans le premier test.
    const response = await addMember(project.id, adminToken, {
      email: target.email,
      role: 'ADMIN',
    });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe('Cet utilisateur est déjà membre du projet.');

    const memberships = await prisma.membership.findMany({
      where: { utilisateurId: target.id, projetId: project.id },
    });
    expect(memberships).toHaveLength(1);
    expect(memberships[0].role).toBe('LECTEUR');
  });

  it("n'écrit pas de ligne REUSSI supplémentaire pour un ajout refusé en 409", async () => {
    const successes = await prisma.auditLog.count({
      where: { projetId: project.id, type: 'AJOUT_MEMBRE', cible: target.email, resultat: 'REUSSI' },
    });

    expect(successes).toBe(1);
  });

  it('deux ajouts simultanés du même utilisateur : un seul réussit, l’autre reçoit 409', async () => {
    const racer = await createUser('course');
    const body = { email: racer.email, role: 'DEVELOPPEUR' };

    const [first, second] = await Promise.all([
      addMember(project.id, adminToken, body),
      addMember(project.id, adminToken, body),
    ]);

    expect([first.status, second.status].sort()).toEqual([201, 409]);
    expect(await prisma.membership.count({
      where: { utilisateurId: racer.id, projetId: project.id },
    })).toBe(1);
  });
});