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

describe('INTEGRATION - Quitter un projet avec PostgreSQL', () => {
  const prefix = `int-leave-${randomUUID()}`;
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
        nom: `Leave ${label}`,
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

  const leave = (projectId, label) => request(app)
    .post(`/projects/${projectId}/leave`)
    .set('Authorization', `Bearer ${token(label)}`);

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

  describe('départ d’un membre normal', () => {
    it('supprime réellement l’adhésion en base (204) sans toucher aux autres membres', async () => {
      const project = await newProject('valide', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

      const response = await leave(project.id, 'bob');

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect(await isMember(project.id, 'bob')).toBe(false);
      expect(await isMember(project.id, 'carol')).toBe(true);
      expect(await isMember(project.id, 'admin')).toBe(true);
    });

    it("écrit une ligne DEPART_VOLONTAIRE dans le journal d'audit", async () => {
      const project = await newProject('audit', { bob: 'LECTEUR' });

      await leave(project.id, 'bob');

      const log = await prisma.auditLog.findFirst({
        where: { projetId: project.id, type: 'DEPART_VOLONTAIRE', resultat: 'REUSSI' },
      });
      expect(log).not.toBeNull();
      expect(log.auteurId).toBe(users.bob.id);
      expect(log.cible).toBe(users.bob.email);
      expect(log.detail).toBe('Rôle : LECTEUR');
    });

    it("le projet disparaît de « Mes projets » et l'accès est coupé immédiatement", async () => {
      const project = await newProject('acces-coupe', { bob: 'DEVELOPPEUR' });

      await leave(project.id, 'bob');

      const projects = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token('bob')}`);
      expect(projects.body.map((p) => p.id)).not.toContain(project.id);

      const members = await request(app)
        .get(`/projects/${project.id}/members`)
        .set('Authorization', `Bearer ${token('bob')}`);
      expect(members.status).toBe(403);
    });

    it('conserve les lignes du journal de la personne qui part (RG-32)', async () => {
      const project = await newProject('journal-conserve', { bob: 'DEVELOPPEUR' });
      const secret = await newSecret(project.id, 'DB_PASSWORD');
      await logReveal(project.id, 'bob', secret);

      await leave(project.id, 'bob');

      expect(await prisma.auditLog.count({
        where: { projetId: project.id, auteurId: users.bob.id, type: 'REVELATION_SECRET' },
      })).toBe(1);
    });

    it("un Admin peut partir quand il y a un autre Admin, et l'autre reste", async () => {
      const project = await newProject('deux-admins', { bob: 'ADMIN' });

      const response = await leave(project.id, 'admin');

      expect(response.status).toBe(204);
      expect(await isMember(project.id, 'admin')).toBe(false);
      expect(await isMember(project.id, 'bob')).toBe(true);
    });

    it('un second départ du même membre est refusé (403), jamais une erreur serveur', async () => {
      const project = await newProject('double-depart', { bob: 'LECTEUR' });

      expect((await leave(project.id, 'bob')).status).toBe(204);
      expect((await leave(project.id, 'bob')).status).toBe(403);
    });
  });

  describe('alerte des secrets à changer (CRY-28)', () => {
    it("liste uniquement les secrets révélés avec succès par la personne, dans ce projet", async () => {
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

      expect((await leave(project.id, 'bob')).status).toBe(204);

      const alerts = await alertsOf(project.id, 'bob');
      expect(alerts).toHaveLength(1);
      expect(alerts[0].secrets.map((s) => s.secretId)).toEqual([revealedTwice.id]);

      expect(await alertsOf(otherProject.id, 'bob')).toHaveLength(0);
    });

    it("ne crée aucune alerte quand la personne n'avait rien révélé", async () => {
      const project = await newProject('alerte-vide', { bob: 'LECTEUR' });

      await leave(project.id, 'bob');

      expect(await prisma.alert.count({ where: { projetId: project.id } })).toBe(0);
    });
  });

  describe('départ du seul Admin refusé', () => {
    it('refuse le départ du seul membre du projet (409) et ne change rien', async () => {
      const project = await newProject('seul');

      const response = await leave(project.id, 'admin');

      expect(response.status).toBe(409);
      expect(response.body.error.message).toBe('Nommez un autre Admin avant de quitter le projet.');
      expect(await isMember(project.id, 'admin')).toBe(true);
      expect(await prisma.auditLog.count({
        where: { projetId: project.id, type: 'DEPART_VOLONTAIRE' },
      })).toBe(0);
      expect(await prisma.alert.count({ where: { projetId: project.id } })).toBe(0);
    });

    it("refuse aussi quand il y a d'autres membres, mais aucun autre Admin", async () => {
      const project = await newProject('seul-admin', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

      const response = await leave(project.id, 'admin');

      expect(response.status).toBe(409);
      expect(await prisma.membership.count({ where: { projetId: project.id } })).toBe(3);
    });

    it('les autres membres, eux, peuvent partir même s’il n’y a qu’un Admin', async () => {
      const project = await newProject('autres-partent', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

      expect((await leave(project.id, 'bob')).status).toBe(204);
      expect((await leave(project.id, 'carol')).status).toBe(204);
      expect(await prisma.membership.count({ where: { projetId: project.id } })).toBe(1);

      // L'Admin est maintenant seul : il ne peut toujours pas partir.
      expect((await leave(project.id, 'admin')).status).toBe(409);
    });

    it("après avoir nommé un autre Admin, le premier peut partir, puis l'autre est protégé", async () => {
      const project = await newProject('transfert', { bob: 'DEVELOPPEUR' });

      expect((await leave(project.id, 'admin')).status).toBe(409);

      await prisma.membership.update({
        where: { utilisateurId_projetId: { utilisateurId: users.bob.id, projetId: project.id } },
        data: { role: 'ADMIN' },
      });

      expect((await leave(project.id, 'admin')).status).toBe(204);
      expect((await leave(project.id, 'bob')).status).toBe(409);
      expect(await isMember(project.id, 'bob')).toBe(true);
    });

    it('deux Admins qui partent en même temps : un seul part, il reste toujours un Admin', async () => {
      const project = await newProject('course', { bob: 'ADMIN' });

      const [first, second] = await Promise.all([
        leave(project.id, 'admin'),
        leave(project.id, 'bob'),
      ]);

      expect([first.status, second.status].sort()).toEqual([204, 409]);
      expect(await prisma.membership.count({
        where: { projetId: project.id, role: 'ADMIN' },
      })).toBe(1);
    });
  });

  describe('accès refusé', () => {
    it("refuse (403) quelqu'un qui n'est pas membre, et journalise le refus", async () => {
      const project = await newProject('non-membre');

      const response = await leave(project.id, 'dave');

      expect(response.status).toBe(403);
      const log = await prisma.auditLog.findFirst({
        where: {
          projetId: project.id,
          auteurId: users.dave.id,
          type: 'DEPART_VOLONTAIRE',
          resultat: 'REFUSE',
        },
      });
      expect(log).not.toBeNull();
    });

    it("refuse (403) un projet qui n'existe pas", async () => {
      const response = await request(app)
        .post(`/projects/${randomUUID()}/leave`)
        .set('Authorization', `Bearer ${token('admin')}`);

      expect(response.status).toBe(403);
    });
  });
});