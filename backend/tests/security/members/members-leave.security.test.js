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

describe('SECURITY - Quitter un projet', () => {
  const prefix = `sec-leave-${randomUUID()}`;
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

  const leave = (projectId, bearer) => request(app)
    .post(`/projects/${projectId}/leave`)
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
        { utilisateurId: users.leaver.id, projetId: otherProject.id, role: 'LECTEUR' },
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
    it('refuse une requête sans jeton', async () => {
      const response = await request(app).post(`/projects/${project.id}/leave`);

      expect(response.status).toBe(401);
    });

    it('refuse un jeton signé avec une autre clé', async () => {
      const response = await leave(project.id, sign(users.reader.id, 'une-autre-cle-secrete-de-32-caracteres-minimum'));

      expect(response.status).toBe(401);
    });

    it('refuse un jeton expiré', async () => {
      const response = await leave(project.id, sign(users.reader.id, env.JWT_SECRET, { expiresIn: '-1h' }));

      expect(response.status).toBe(401);
    });

    it('refuse un jeton sans algorithme (alg=none)', async () => {
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({ id: users.reader.id })).toString('base64url');

      const response = await leave(project.id, `${header}.${payload}.`);

      expect(response.status).toBe(401);
    });

    it('ne retire personne après ces refus', async () => {
      expect(await isMember('reader', project.id)).toBe(true);
    });
  });

  describe("impossible de faire partir quelqu'un d'autre", () => {
    it('ignore un identifiant de membre envoyé dans le corps, la requête ou l’URL', async () => {
      const response = await request(app)
        .post(`/projects/${project.id}/leave?userId=${users.reader.id}`)
        .set('Authorization', `Bearer ${token('developer')}`)
        .send({ userId: users.reader.id, utilisateurId: users.reader.id, id: users.reader.id });

      expect(response.status).toBe(204);
      expect(await isMember('developer', project.id)).toBe(false);
      expect(await isMember('reader', project.id)).toBe(true);
    });

    it("ne touche que l'appelant : un Admin ne retire personne en quittant", async () => {
      expect(await isMember('admin', project.id)).toBe(true);
      expect(await isMember('reader', project.id)).toBe(true);
    });

    it("quitter un projet n'affecte pas les adhésions de la même personne dans un autre projet", async () => {
      const response = await leave(project.id, token('leaver'));

      expect(response.status).toBe(204);
      expect(await isMember('leaver', project.id)).toBe(false);
      expect(await isMember('leaver', otherProject.id)).toBe(true);
    });
  });

  describe('accès refusé et fuites', () => {
    it("quelqu'un d'extérieur ne peut pas « quitter » (donc sonder) un projet", async () => {
      const response = await leave(project.id, token('outsider'));

      expect(response.status).toBe(403);
    });

    it('renvoie la même réponse 403 pour un projet inexistant et un projet étranger', async () => {
      const unknown = await leave(randomUUID(), token('outsider'));
      const foreign = await leave(project.id, token('outsider'));

      expect(unknown.status).toBe(403);
      expect(foreign.status).toBe(403);
      expect(unknown.body.error.message).toBe(foreign.body.error.message);
    });

    it('journalise chaque tentative refusée', async () => {
      const refusals = await prisma.auditLog.count({
        where: {
          projetId: project.id,
          auteurId: users.outsider.id,
          type: 'DEPART_VOLONTAIRE',
          resultat: 'REFUSE',
        },
      });

      expect(refusals).toBeGreaterThanOrEqual(2);
    });

    it('la réponse 204 ne contient aucun corps', async () => {
      const response = await leave(project.id, token('reader'));

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
    });

    it('les erreurs ne contiennent ni trace d’exécution ni détail SQL', async () => {
      const response = await leave(project.id, token('outsider'));

      expect(JSON.stringify(response.body)).not.toMatch(/prisma|stack|at \w+ \(|SELECT|DELETE/i);
    });
  });

  describe('entrées malveillantes', () => {
    it("rejette un identifiant de projet qui n'est pas un UUID (injection SQL dans le chemin)", async () => {
      const response = await leave("1'%20OR%20'1'='1", token('admin'));

      expect(response.status).toBe(400);
    });

    it('rejette un identifiant de projet vide ou tronqué', async () => {
      const truncated = await leave(project.id.slice(0, 20), token('admin'));

      expect(truncated.status).toBe(400);
    });
  });

  describe('accès coupé immédiatement (RG-14)', () => {
    it('un jeton encore valide ne donne plus aucun droit après le départ', async () => {
      // `reader` a quitté le projet plus haut : son jeton n'a pas expiré, mais il n'est plus membre.
      const members = await request(app)
        .get(`/projects/${project.id}/members`)
        .set('Authorization', `Bearer ${token('reader')}`);
      const selfRole = await request(app)
        .put(`/projects/${project.id}/members/${users.reader.id}`)
        .set('Authorization', `Bearer ${token('reader')}`)
        .send({ role: 'ADMIN' });
      const again = await leave(project.id, token('reader'));

      expect(members.status).toBe(403);
      expect(selfRole.status).toBe(403);
      expect(again.status).toBe(403);
      expect(await isMember('reader', project.id)).toBe(false);
    });
  });

  describe('protection du dernier Admin', () => {
    it('le seul Admin ne peut pas quitter le projet, quel que soit le nombre de tentatives', async () => {
      const responses = await Promise.all([
        leave(project.id, token('admin')),
        leave(project.id, token('admin')),
        leave(project.id, token('admin')),
      ]);

      expect(responses.map((r) => r.status)).toEqual([409, 409, 409]);
      expect(await isMember('admin', project.id)).toBe(true);
    });

    it('des départs simultanés ne peuvent jamais laisser un projet sans Admin', async () => {
      const racing = await createProject('course', 'admin');
      await prisma.membership.create({
        data: { utilisateurId: users.developer.id, projetId: racing.id, role: 'ADMIN' },
      });

      const responses = await Promise.all([
        leave(racing.id, token('admin')),
        leave(racing.id, token('developer')),
        leave(racing.id, token('admin')),
      ]);

      expect(responses.some((r) => r.status === 204)).toBe(true);
      expect(responses.every((r) => [204, 403, 409].includes(r.status))).toBe(true);
      expect(await prisma.membership.count({
        where: { projetId: racing.id, role: 'ADMIN' },
      })).toBeGreaterThanOrEqual(1);
    });
  });
});