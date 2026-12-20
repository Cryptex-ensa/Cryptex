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

describe('INTEGRATION - Retirer un membre avec PostgreSQL', () => {
  const prefix = `int-remove-${randomUUID()}`;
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
        nom: `Remove ${label}`,
        email: `${prefix}-${label}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });
    createdUserIds.push(users[label].id);
  }

  // Crée un projet dont `admin` est l'Admin, puis ajoute les autres membres directement en base.
  async function newProject(label, members = {}) {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token('admin')}`)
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

  const newSecret = (projectId, nom) => prisma.secret.create({
    data: {
      projetId: projectId,
      nom,
      environnement: 'DEV',
      valeurChiffree: 'x',
      iv: 'x',
      tag: 'x',
    },
  });

  const logReveal = (projectId, label, secret, resultat = 'REUSSI') => prisma.auditLog.create({
    data: {
      projetId: projectId,
      auteurId: users[label].id,
      type: 'REVELATION_SECRET',
      cible: secret.nom,
      secretId: secret.id,
      environnement: 'DEV',
      resultat,
    },
  });

  const removeMember = (projectId, caller, targetLabel) => request(app)
    .delete(`/projects/${projectId}/members/${users[targetLabel].id}`)
    .set('Authorization', `Bearer ${token(caller)}`);

  const isMember = async (projectId, label) => (await prisma.membership.findUnique({
    where: { utilisateurId_projetId: { utilisateurId: users[label].id, projetId: projectId } },
  })) !== null;

  const alertsOf = (projectId, label) => prisma.alert.findMany({
    where: { projetId: projectId, utilisateurId: users[label].id },
    include: { secrets: true },
  });

  beforeAll(async () => {
    await prisma.$connect();
    await Promise.all(['admin', 'bob', 'carol', 'dave'].map(createUser));
  });

  afterAll(async () => {
    if (createdProjectIds.length > 0) {
      await prisma.alert.deleteMany({ where: { projetId: { in: createdProjectIds } } });
      await prisma.auditLog.deleteMany({ where: { projetId: { in: createdProjectIds } } });
      await prisma.secret.deleteMany({ where: { projetId: { in: createdProjectIds } } });
      await prisma.membership.deleteMany({ where: { projetId: { in: createdProjectIds } } });
      await prisma.project.deleteMany({ where: { id: { in: createdProjectIds } } });
    }

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }

    await prisma.$disconnect();
  });

  describe('retrait valide', () => {
    it('supprime réellement l’adhésion en base (204)', async () => {
      const project = await newProject('valide', { bob: 'DEVELOPPEUR' });

      const response = await removeMember(project.id, 'admin', 'bob');

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect(await isMember(project.id, 'bob')).toBe(false);
    });

    it("écrit une ligne RETRAIT_MEMBRE dans le journal d'audit", async () => {
      const project = await newProject('audit', { bob: 'LECTEUR' });

      await removeMember(project.id, 'admin', 'bob');

      const log = await prisma.auditLog.findFirst({
        where: { projetId: project.id, type: 'RETRAIT_MEMBRE', resultat: 'REUSSI' },
      });
      expect(log).not.toBeNull();
      expect(log.auteurId).toBe(users.admin.id);
      expect(log.cible).toBe(users.bob.email);
      expect(log.detail).toBe('Rôle : LECTEUR');
    });

    it("coupe l'accès immédiatement (US-10b, critère 2)", async () => {
      const project = await newProject('acces-coupe', { bob: 'DEVELOPPEUR' });

      await removeMember(project.id, 'admin', 'bob');

      const projects = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token('bob')}`);
      expect(projects.body.map((p) => p.id)).not.toContain(project.id);

      const members = await request(app)
        .get(`/projects/${project.id}/members`)
        .set('Authorization', `Bearer ${token('bob')}`);
      expect(members.status).toBe(403);
    });

    it('conserve les lignes du journal de la personne retirée (RG-32)', async () => {
      const project = await newProject('journal-conserve', { bob: 'DEVELOPPEUR' });
      const secret = await newSecret(project.id, 'DB_PASSWORD');
      await logReveal(project.id, 'bob', secret);

      await removeMember(project.id, 'admin', 'bob');

      expect(await prisma.auditLog.count({
        where: { projetId: project.id, auteurId: users.bob.id, type: 'REVELATION_SECRET' },
      })).toBe(1);
    });

    it('un Admin peut retirer un autre Admin quand il en reste un (RG-16)', async () => {
      const project = await newProject('admin-retire-admin', { bob: 'ADMIN' });

      expect((await removeMember(project.id, 'admin', 'bob')).status).toBe(204);
      expect(await isMember(project.id, 'bob')).toBe(false);
    });

    it("un Admin peut se retirer lui-même s'il y a un autre Admin", async () => {
      const project = await newProject('auto-retrait', { bob: 'ADMIN' });

      expect((await removeMember(project.id, 'admin', 'admin')).status).toBe(204);
      expect(await isMember(project.id, 'admin')).toBe(false);
      expect(await isMember(project.id, 'bob')).toBe(true);
    });
  });

  describe("alerte des secrets à changer (CRY-28)", () => {
    it("liste uniquement les secrets révélés avec succès par la personne retirée, dans ce projet", async () => {
      const project = await newProject('alerte', { bob: 'DEVELOPPEUR', carol: 'DEVELOPPEUR' });
      const otherProject = await newProject('alerte-autre', { bob: 'DEVELOPPEUR' });

      const revealedTwice = await newSecret(project.id, 'API_KEY');
      const refused = await newSecret(project.id, 'REFUSE_KEY');
      const byCarol = await newSecret(project.id, 'CAROL_KEY');
      const inOtherProject = await newSecret(otherProject.id, 'AUTRE_PROJET_KEY');

      await logReveal(project.id, 'bob', revealedTwice);
      await logReveal(project.id, 'bob', revealedTwice);
      await logReveal(project.id, 'bob', refused, 'REFUSE');
      await logReveal(project.id, 'carol', byCarol);
      await logReveal(otherProject.id, 'bob', inOtherProject);

      expect((await removeMember(project.id, 'admin', 'bob')).status).toBe(204);

      const alerts = await alertsOf(project.id, 'bob');
      expect(alerts).toHaveLength(1);
      expect(alerts[0].secrets.map((s) => s.secretId)).toEqual([revealedTwice.id]);

      // Rien n'est déclenché pour l'autre projet.
      expect(await alertsOf(otherProject.id, 'bob')).toHaveLength(0);
    });

    it("crée une alerte vide quand la personne n'avait rien révélé", async () => {
      const project = await newProject('alerte-vide', { bob: 'LECTEUR' });

      await removeMember(project.id, 'admin', 'bob');

      const alerts = await alertsOf(project.id, 'bob');
      expect(alerts).toHaveLength(1);
      expect(alerts[0].secrets).toHaveLength(0);
    });

    it("ne crée aucune alerte si le retrait est refusé", async () => {
      const project = await newProject('alerte-refus', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

      await removeMember(project.id, 'bob', 'carol');
      await removeMember(project.id, 'admin', 'admin');

      expect(await prisma.alert.count({ where: { projetId: project.id } })).toBe(0);
    });
  });

  describe('non-Admin refusé', () => {
    it('refuse un Développeur : adhésion conservée, refus journalisé, aucune alerte', async () => {
      const project = await newProject('refus', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

      const response = await removeMember(project.id, 'bob', 'carol');

      expect(response.status).toBe(403);
      expect(await isMember(project.id, 'carol')).toBe(true);

      const log = await prisma.auditLog.findFirst({
        where: {
          projetId: project.id,
          auteurId: users.bob.id,
          type: 'RETRAIT_MEMBRE',
          resultat: 'REFUSE',
        },
      });
      expect(log).not.toBeNull();
      expect(await prisma.alert.count({ where: { projetId: project.id } })).toBe(0);
    });

    it("refuse (403) un projet qui n'existe pas", async () => {
      const response = await request(app)
        .delete(`/projects/${randomUUID()}/members/${users.bob.id}`)
        .set('Authorization', `Bearer ${token('admin')}`);

      expect(response.status).toBe(403);
    });
  });

  describe('cible introuvable', () => {
    it("renvoie 404 pour quelqu'un qui n'est pas membre, et un second retrait donne 404", async () => {
      const project = await newProject('cible-absente', { bob: 'LECTEUR' });

      expect((await removeMember(project.id, 'admin', 'dave')).status).toBe(404);

      expect((await removeMember(project.id, 'admin', 'bob')).status).toBe(204);
      expect((await removeMember(project.id, 'admin', 'bob')).status).toBe(404);
    });
  });

  describe('cas limites : dernier Admin et dernier membre', () => {
    it('refuse que le seul membre du projet se retire (409) et ne change rien', async () => {
      const project = await newProject('seul');

      const response = await removeMember(project.id, 'admin', 'admin');

      expect(response.status).toBe(409);
      expect(response.body.error.message).toBe('Un projet doit toujours avoir au moins un Admin.');
      expect(await isMember(project.id, 'admin')).toBe(true);
      expect(await prisma.auditLog.count({
        where: { projetId: project.id, type: 'RETRAIT_MEMBRE' },
      })).toBe(0);
      expect(await prisma.alert.count({ where: { projetId: project.id } })).toBe(0);
    });

    it("autorise de retirer le dernier membre non-Admin : l'Admin reste seul", async () => {
      const project = await newProject('admin-reste-seul', { bob: 'LECTEUR' });

      expect((await removeMember(project.id, 'admin', 'bob')).status).toBe(204);

      expect(await prisma.membership.count({ where: { projetId: project.id } })).toBe(1);
      expect((await removeMember(project.id, 'admin', 'admin')).status).toBe(409);
    });

    it('après le retrait du premier Admin, le second devient protégé', async () => {
      const project = await newProject('relais', { bob: 'ADMIN' });

      expect((await removeMember(project.id, 'admin', 'admin')).status).toBe(204);
      expect((await removeMember(project.id, 'bob', 'bob')).status).toBe(409);
      expect(await isMember(project.id, 'bob')).toBe(true);
    });

    it('deux Admins qui se retirent en même temps : un seul gagne, il reste toujours un Admin', async () => {
      const project = await newProject('course', { bob: 'ADMIN' });

      const [first, second] = await Promise.all([
        removeMember(project.id, 'admin', 'bob'),
        removeMember(project.id, 'bob', 'admin'),
      ]);

      expect([first.status, second.status].sort()).toEqual([204, 403]);
      expect(await prisma.membership.count({
        where: { projetId: project.id, role: 'ADMIN' },
      })).toBe(1);
    });
  });
});