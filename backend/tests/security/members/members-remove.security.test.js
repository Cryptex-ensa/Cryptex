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

describe('SECURITY - Retirer un membre', () => {
  const prefix = `sec-remove-${randomUUID()}`;
  const createdUserIds = [];
  const createdProjectIds = [];
  const users = {};

  let project;
  let otherProject;

  const sign = (userId, secret = env.JWT_SECRET, options = {}) => jwt.sign(
    { id: userId },
    secret,
    { algorithm: 'HS256', expiresIn: '1h', ...options },
  );
  const token = (label) => sign(users[label].id);

  async function createUser(label) {
    users[label] = await prisma.user.create({
      data: {
        nom: `Security ${label}`,
        email: `${prefix}-${label}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });
    createdUserIds.push(users[label].id);
  }

  async function createProject(label, ownerLabel) {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token(ownerLabel)}`)
      .send({ nom: `${prefix}-${label}` });
    expect(response.status).toBe(201);
    createdProjectIds.push(response.body.id);
    return response.body;
  }

  const del = (projectId, userId, bearer) => request(app)
    .delete(`/projects/${projectId}/members/${userId}`)
    .set('Authorization', `Bearer ${bearer}`);

  const isMember = async (label, projectId) => (await prisma.membership.findUnique({
    where: { utilisateurId_projetId: { utilisateurId: users[label].id, projetId: projectId } },
  })) !== null;

  beforeAll(async () => {
    await prisma.$connect();
    await Promise.all(['admin', 'developer', 'reader', 'outsider', 'victim', 'leaver'].map(createUser));

    project = await createProject('projet', 'admin');
    otherProject = await createProject('projet-prive', 'victim');

    await prisma.membership.createMany({
      data: [
        { utilisateurId: users.developer.id, projetId: project.id, role: 'DEVELOPPEUR' },
        { utilisateurId: users.reader.id, projetId: project.id, role: 'LECTEUR' },
        { utilisateurId: users.leaver.id, projetId: project.id, role: 'DEVELOPPEUR' },
      ],
    });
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

  describe('authentification', () => {
    const attempt = (bearer) => del(project.id, users.reader.id, bearer);

    it('refuse une requête sans jeton', async () => {
      const response = await request(app).delete(`/projects/${project.id}/members/${users.reader.id}`);

      expect(response.status).toBe(401);
    });

    it('refuse un jeton signé avec une autre clé', async () => {
      const response = await attempt(sign(users.admin.id, 'une-autre-cle-secrete-de-32-caracteres-minimum'));

      expect(response.status).toBe(401);
    });

    it('refuse un jeton expiré', async () => {
      const response = await attempt(sign(users.admin.id, env.JWT_SECRET, { expiresIn: '-1h' }));

      expect(response.status).toBe(401);
    });

    it('refuse un jeton sans algorithme (alg=none)', async () => {
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({ id: users.admin.id })).toString('base64url');

      const response = await attempt(`${header}.${payload}.`);

      expect(response.status).toBe(401);
    });

    it('ne retire personne après ces refus', async () => {
      expect(await isMember('reader', project.id)).toBe(true);
    });
  });

  describe('contrôle des droits (RG-09)', () => {
    it('un Développeur ne peut retirer ni un Admin, ni un collègue, ni lui-même', async () => {
      const admin = await del(project.id, users.admin.id, token('developer'));
      const colleague = await del(project.id, users.reader.id, token('developer'));
      const self = await del(project.id, users.developer.id, token('developer'));

      expect([admin.status, colleague.status, self.status]).toEqual([403, 403, 403]);
      expect(await isMember('admin', project.id)).toBe(true);
      expect(await isMember('reader', project.id)).toBe(true);
      expect(await isMember('developer', project.id)).toBe(true);
    });

    it('un Lecteur ne peut retirer personne', async () => {
      const response = await del(project.id, users.developer.id, token('reader'));

      expect(response.status).toBe(403);
      expect(await isMember('developer', project.id)).toBe(true);
    });

    it("quelqu'un d'extérieur au projet ne peut retirer personne", async () => {
      const response = await del(project.id, users.reader.id, token('outsider'));

      expect(response.status).toBe(403);
      expect(await isMember('reader', project.id)).toBe(true);
    });

    it("être Admin d'un projet ne donne aucun droit sur un autre projet (IDOR)", async () => {
      const response = await del(otherProject.id, users.victim.id, token('admin'));

      expect(response.status).toBe(403);
      expect(await isMember('victim', otherProject.id)).toBe(true);
    });

    it('renvoie la même réponse 403 pour un projet inexistant et un projet étranger', async () => {
      const unknown = await del(randomUUID(), users.victim.id, token('outsider'));
      const foreign = await del(project.id, users.reader.id, token('outsider'));

      expect(unknown.status).toBe(403);
      expect(foreign.status).toBe(403);
      expect(unknown.body.error.message).toBe(foreign.body.error.message);
    });

    it("ne révèle pas qui est membre à une personne sans droit (pas d'énumération)", async () => {
      const member = await del(project.id, users.reader.id, token('developer'));
      const stranger = await del(project.id, users.outsider.id, token('developer'));

      expect(member.status).toBe(403);
      expect(stranger.status).toBe(403);
      expect(member.body).toEqual(stranger.body);
    });

    it('journalise chaque tentative refusée', async () => {
      const refusals = await prisma.auditLog.count({
        where: { projetId: project.id, type: 'RETRAIT_MEMBRE', resultat: 'REFUSE' },
      });

      expect(refusals).toBeGreaterThanOrEqual(6);
    });

    it('un refus ne déclenche aucune alerte', async () => {
      expect(await prisma.alert.count({ where: { projetId: project.id } })).toBe(0);
    });
  });

  describe('entrées malveillantes', () => {
    it("rejette un identifiant de membre qui n'est pas un UUID (injection SQL dans le chemin)", async () => {
      const response = await del(project.id, "1'%20OR%20'1'='1", token('admin'));

      expect(response.status).toBe(400);
    });

    it("rejette un identifiant de projet qui n'est pas un UUID", async () => {
      const response = await del("1'%20OR%20'1'='1", users.reader.id, token('admin'));

      expect(response.status).toBe(400);
    });

    it('ignore un corps de requête : seule l’URL décide de la cible', async () => {
      const response = await request(app)
        .delete(`/projects/${project.id}/members/${users.reader.id}`)
        .set('Authorization', `Bearer ${token('developer')}`)
        .send({ userId: users.developer.id, role: 'ADMIN' });

      expect(response.status).toBe(403);
      expect(await isMember('reader', project.id)).toBe(true);
    });
  });

  describe('accès coupé immédiatement (RG-14)', () => {
    it("un jeton encore valide ne donne plus aucun droit après le retrait", async () => {
      // `leaver` garde un jeton non expiré, mais n'est plus membre une fois retiré.
      const leaverToken = token('leaver');

      expect((await del(project.id, users.leaver.id, token('admin'))).status).toBe(204);

      const members = await request(app)
        .get(`/projects/${project.id}/members`)
        .set('Authorization', `Bearer ${leaverToken}`);
      const selfAdd = await request(app)
        .post(`/projects/${project.id}/members`)
        .set('Authorization', `Bearer ${leaverToken}`)
        .send({ email: users.leaver.email, role: 'ADMIN' });
      const selfRole = await request(app)
        .put(`/projects/${project.id}/members/${users.leaver.id}`)
        .set('Authorization', `Bearer ${leaverToken}`)
        .send({ role: 'ADMIN' });

      expect(members.status).toBe(403);
      expect(selfAdd.status).toBe(403);
      expect(selfRole.status).toBe(403);
      expect(await isMember('leaver', project.id)).toBe(false);
    });

    it('un second retrait de la même personne renvoie 404, jamais une erreur serveur', async () => {
      const response = await del(project.id, users.leaver.id, token('admin'));

      expect(response.status).toBe(404);
    });
  });

  describe('protection du dernier Admin et cohérence', () => {
    it('le seul Admin ne peut pas être retiré, même par lui-même', async () => {
      const response = await del(project.id, users.admin.id, token('admin'));

      expect(response.status).toBe(409);
      expect(await isMember('admin', project.id)).toBe(true);
    });

    it('des retraits simultanés ne peuvent jamais laisser un projet sans Admin', async () => {
      const racing = await createProject('course', 'admin');
      await prisma.membership.create({
        data: { utilisateurId: users.developer.id, projetId: racing.id, role: 'ADMIN' },
      });

      const responses = await Promise.all([
        del(racing.id, users.developer.id, token('admin')),
        del(racing.id, users.admin.id, token('developer')),
        del(racing.id, users.admin.id, token('admin')),
      ]);

      expect(responses.some((r) => r.status === 204)).toBe(true);
      expect(await prisma.membership.count({
        where: { projetId: racing.id, role: 'ADMIN' },
      })).toBeGreaterThanOrEqual(1);
    });
  });

  describe('fuite d’informations', () => {
    it('la réponse 204 ne contient aucun corps', async () => {
      const project2 = await createProject('sans-corps', 'admin');
      await prisma.membership.create({
        data: { utilisateurId: users.reader.id, projetId: project2.id, role: 'LECTEUR' },
      });

      const response = await del(project2.id, users.reader.id, token('admin'));

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
    });

    it('les erreurs ne contiennent ni trace d’exécution ni détail SQL', async () => {
      const response = await del(project.id, users.reader.id, token('outsider'));

      expect(JSON.stringify(response.body)).not.toMatch(/prisma|stack|at \w+ \(|SELECT|DELETE/i);
    });
  });
});