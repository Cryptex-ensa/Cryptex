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

describe('INTEGRATION - Changer le rôle d’un membre avec PostgreSQL', () => {
  const prefix = `int-role-${randomUUID()}`;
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
        nom: `Role ${label}`,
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

  const changeRole = (projectId, caller, targetLabel, role) => request(app)
    .put(`/projects/${projectId}/members/${users[targetLabel].id}`)
    .set('Authorization', `Bearer ${token(caller)}`)
    .send({ role });

  const roleInDb = async (projectId, label) => (await prisma.membership.findUnique({
    where: { utilisateurId_projetId: { utilisateurId: users[label].id, projetId: projectId } },
  }))?.role;

  beforeAll(async () => {
    await prisma.$connect();
    await Promise.all(['admin', 'bob', 'carol', 'dave'].map(createUser));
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

  describe('changement valide', () => {
    it('modifie réellement le rôle en base', async () => {
      const project = await newProject('valide', { bob: 'LECTEUR' });

      const response = await changeRole(project.id, 'admin', 'bob', 'DEVELOPPEUR');

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ utilisateurId: users.bob.id, role: 'DEVELOPPEUR' });
      expect(await roleInDb(project.id, 'bob')).toBe('DEVELOPPEUR');
    });

    it("écrit l'ancien et le nouveau rôle dans le journal d'audit", async () => {
      const project = await newProject('audit', { bob: 'LECTEUR' });

      await changeRole(project.id, 'admin', 'bob', 'ADMIN');

      const log = await prisma.auditLog.findFirst({
        where: { projetId: project.id, type: 'CHANGEMENT_ROLE', resultat: 'REUSSI' },
      });
      expect(log).not.toBeNull();
      expect(log.auteurId).toBe(users.admin.id);
      expect(log.cible).toBe(users.bob.email);
      expect(log.detail).toBe('Ancien rôle : LECTEUR → Nouveau rôle : ADMIN');
    });

    it('crée une notification ROLE_CHANGE non lue pour la personne concernée', async () => {
      const project = await newProject('notification', { bob: 'LECTEUR' });

      await changeRole(project.id, 'admin', 'bob', 'DEVELOPPEUR');

      const notifications = await prisma.notification.findMany({
        where: { utilisateurId: users.bob.id, type: 'ROLE_CHANGE', message: { contains: project.nom } },
      });
      expect(notifications).toHaveLength(1);
      expect(notifications[0].lue).toBe(false);
      expect(notifications[0].message).toContain('DEVELOPPEUR');
    });

    it('le membre voit tout de suite son nouveau rôle dans « Mes projets »', async () => {
      const project = await newProject('mes-projets', { bob: 'LECTEUR' });

      await changeRole(project.id, 'admin', 'bob', 'DEVELOPPEUR');

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token('bob')}`);
      expect(response.body).toContainEqual({ id: project.id, nom: project.nom, role: 'DEVELOPPEUR' });
    });

    it('le nouveau rôle s’applique immédiatement (US-10a, critère 1)', async () => {
      const project = await newProject('immediat', { bob: 'LECTEUR', carol: 'LECTEUR' });

      expect((await changeRole(project.id, 'bob', 'carol', 'DEVELOPPEUR')).status).toBe(403);

      await changeRole(project.id, 'admin', 'bob', 'ADMIN');
      expect((await changeRole(project.id, 'bob', 'carol', 'DEVELOPPEUR')).status).toBe(200);

      await changeRole(project.id, 'admin', 'bob', 'LECTEUR');
      expect((await changeRole(project.id, 'bob', 'carol', 'LECTEUR')).status).toBe(403);
    });

    it('ne modifie rien, ne journalise rien et ne notifie pas si le rôle est déjà le bon', async () => {
      const project = await newProject('identique', { bob: 'DEVELOPPEUR' });

      const response = await changeRole(project.id, 'admin', 'bob', 'DEVELOPPEUR');

      expect(response.status).toBe(200);
      expect(await prisma.auditLog.count({
        where: { projetId: project.id, type: 'CHANGEMENT_ROLE' },
      })).toBe(0);
      expect(await prisma.notification.count({
        where: { utilisateurId: users.bob.id, message: { contains: project.nom } },
      })).toBe(0);
    });
  });

  describe('non-Admin refusé', () => {
    it('refuse un Développeur : rôle inchangé, refus journalisé, aucune notification', async () => {
      const project = await newProject('refus', { bob: 'DEVELOPPEUR', carol: 'LECTEUR' });

      const response = await changeRole(project.id, 'bob', 'carol', 'ADMIN');

      expect(response.status).toBe(403);
      expect(await roleInDb(project.id, 'carol')).toBe('LECTEUR');

      const log = await prisma.auditLog.findFirst({
        where: {
          projetId: project.id,
          auteurId: users.bob.id,
          type: 'CHANGEMENT_ROLE',
          resultat: 'REFUSE',
        },
      });
      expect(log).not.toBeNull();
      expect(await prisma.notification.count({
        where: { utilisateurId: users.carol.id, message: { contains: project.nom } },
      })).toBe(0);
    });

    it("refuse (403) un projet qui n'existe pas", async () => {
      const response = await request(app)
        .put(`/projects/${randomUUID()}/members/${users.bob.id}`)
        .set('Authorization', `Bearer ${token('admin')}`)
        .send({ role: 'ADMIN' });

      expect(response.status).toBe(403);
    });
  });

  describe('cible introuvable', () => {
    it("renvoie 404 pour quelqu'un qui n'est pas membre du projet", async () => {
      const project = await newProject('cible-absente');

      const response = await changeRole(project.id, 'admin', 'dave', 'LECTEUR');

      expect(response.status).toBe(404);
      expect(await roleInDb(project.id, 'dave')).toBeUndefined();
    });
  });

  describe('dernier Admin protégé', () => {
    it('refuse que le seul Admin se rétrograde (409) et ne change rien', async () => {
      const project = await newProject('dernier-admin', { bob: 'LECTEUR' });

      const response = await changeRole(project.id, 'admin', 'admin', 'LECTEUR');

      expect(response.status).toBe(409);
      expect(response.body.error.message).toBe('Un projet doit toujours avoir au moins un Admin.');
      expect(await roleInDb(project.id, 'admin')).toBe('ADMIN');
      expect(await prisma.auditLog.count({
        where: { projetId: project.id, type: 'CHANGEMENT_ROLE' },
      })).toBe(0);
    });

    it('autorise la rétrogradation quand un autre Admin existe, puis protège le dernier', async () => {
      const project = await newProject('deux-admins', { bob: 'ADMIN' });

      expect((await changeRole(project.id, 'admin', 'bob', 'LECTEUR')).status).toBe(200);
      expect(await roleInDb(project.id, 'bob')).toBe('LECTEUR');

      // Il ne reste que `admin` : il est maintenant protégé.
      expect((await changeRole(project.id, 'admin', 'admin', 'DEVELOPPEUR')).status).toBe(409);
      expect(await roleInDb(project.id, 'admin')).toBe('ADMIN');
    });

    it('deux Admins qui se rétrogradent en même temps : un seul gagne, il reste toujours un Admin', async () => {
      const project = await newProject('course', { bob: 'ADMIN' });

      const [first, second] = await Promise.all([
        changeRole(project.id, 'admin', 'bob', 'LECTEUR'),
        changeRole(project.id, 'bob', 'admin', 'LECTEUR'),
      ]);

      expect([first.status, second.status].sort()).toEqual([200, 403]);
      expect(await prisma.membership.count({
        where: { projetId: project.id, role: 'ADMIN' },
      })).toBe(1);
    });
  });
});