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

describe('SECURITY - Changer le rôle d’un membre', () => {
  const prefix = `sec-role-${randomUUID()}`;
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

  const put = (projectId, userId, bearer, body) => request(app)
    .put(`/projects/${projectId}/members/${userId}`)
    .set('Authorization', `Bearer ${bearer}`)
    .send(body);

  const roleOf = async (label, projectId) => (await prisma.membership.findUnique({
    where: { utilisateurId_projetId: { utilisateurId: users[label].id, projetId: projectId } },
  }))?.role;

  beforeAll(async () => {
    await prisma.$connect();
    await Promise.all(['admin', 'developer', 'reader', 'outsider', 'victim'].map(createUser));

    project = await createProject('projet', 'admin');
    otherProject = await createProject('projet-prive', 'victim');

    await prisma.membership.createMany({
      data: [
        { utilisateurId: users.developer.id, projetId: project.id, role: 'DEVELOPPEUR' },
        { utilisateurId: users.reader.id, projetId: project.id, role: 'LECTEUR' },
      ],
    });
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

  describe('authentification', () => {
    const attempt = (bearer) => put(project.id, users.reader.id, bearer, { role: 'ADMIN' });

    it('refuse une requête sans jeton', async () => {
      const response = await request(app)
        .put(`/projects/${project.id}/members/${users.reader.id}`)
        .send({ role: 'ADMIN' });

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

    it('ne change aucun rôle après ces refus', async () => {
      expect(await roleOf('reader', project.id)).toBe('LECTEUR');
    });
  });

  describe('élévation de privilèges (RG-09)', () => {
    it("un Développeur ne peut pas se promouvoir Admin", async () => {
      const response = await put(project.id, users.developer.id, token('developer'), { role: 'ADMIN' });

      expect(response.status).toBe(403);
      expect(await roleOf('developer', project.id)).toBe('DEVELOPPEUR');
    });

    it('un Lecteur ne peut ni se promouvoir ni promouvoir quelqu’un d’autre', async () => {
      const self = await put(project.id, users.reader.id, token('reader'), { role: 'ADMIN' });
      const other = await put(project.id, users.developer.id, token('reader'), { role: 'LECTEUR' });

      expect(self.status).toBe(403);
      expect(other.status).toBe(403);
      expect(await roleOf('reader', project.id)).toBe('LECTEUR');
      expect(await roleOf('developer', project.id)).toBe('DEVELOPPEUR');
    });

    it("quelqu'un d'extérieur au projet ne peut pas s'y donner un rôle", async () => {
      const response = await put(project.id, users.outsider.id, token('outsider'), { role: 'ADMIN' });

      expect(response.status).toBe(403);
      expect(await roleOf('outsider', project.id)).toBeUndefined();
    });

    it("être Admin d'un projet ne donne aucun droit sur un autre projet (IDOR)", async () => {
      const response = await put(otherProject.id, users.victim.id, token('admin'), { role: 'LECTEUR' });

      expect(response.status).toBe(403);
      expect(await roleOf('victim', otherProject.id)).toBe('ADMIN');
    });

    it('renvoie la même réponse 403 pour un projet inexistant et un projet étranger', async () => {
      const unknown = await put(randomUUID(), users.victim.id, token('outsider'), { role: 'ADMIN' });
      const foreign = await put(project.id, users.reader.id, token('outsider'), { role: 'ADMIN' });

      expect(unknown.status).toBe(403);
      expect(foreign.status).toBe(403);
      expect(unknown.body.error.message).toBe(foreign.body.error.message);
    });

    it("ne révèle pas qui est membre à une personne sans droit (pas d'énumération)", async () => {
      const member = await put(project.id, users.reader.id, token('developer'), { role: 'ADMIN' });
      const stranger = await put(project.id, users.outsider.id, token('developer'), { role: 'ADMIN' });

      expect(member.status).toBe(403);
      expect(stranger.status).toBe(403);
      expect(member.body).toEqual(stranger.body);
    });

    it('journalise chaque tentative refusée', async () => {
      const refusals = await prisma.auditLog.count({
        where: { projetId: project.id, type: 'CHANGEMENT_ROLE', resultat: 'REFUSE' },
      });

      expect(refusals).toBeGreaterThanOrEqual(4);
    });
  });

  describe('entrées malveillantes', () => {
    it.each([
      ['injection SQL dans le rôle', { role: "ADMIN'; DROP TABLE membres;--" }],
      ['objet à la place du rôle (filtre Prisma)', { role: { not: 'x' } }],
      ['tableau à la place du rôle', { role: ['ADMIN'] }],
      ['rôle en minuscules', { role: 'admin' }],
      ['rôle vide', { role: '' }],
    ])('rejette : %s', async (_label, payload) => {
      const response = await put(project.id, users.reader.id, token('admin'), payload);

      expect(response.status).toBe(400);
      expect(await roleOf('reader', project.id)).toBe('LECTEUR');
    });

    it("rejette l'assignation de masse (champ en trop)", async () => {
      const response = await put(project.id, users.reader.id, token('admin'), {
        role: 'DEVELOPPEUR',
        projetId: otherProject.id,
        utilisateurId: users.outsider.id,
      });

      expect(response.status).toBe(400);
      expect(await roleOf('reader', project.id)).toBe('LECTEUR');
    });

    it("rejette un identifiant de membre qui n'est pas un UUID (chemin piégé)", async () => {
      const response = await put(project.id, "1'%20OR%20'1'='1", token('admin'), { role: 'ADMIN' });

      expect(response.status).toBe(400);
    });

    it('rejette un corps de plus de 16 Ko', async () => {
      const response = await put(project.id, users.reader.id, token('admin'), {
        role: 'ADMIN',
        remplissage: 'x'.repeat(20_000),
      });

      expect(response.status).toBe(413);
    });
  });

  describe('protection du dernier Admin et cohérence', () => {
    it('le seul Admin ne peut pas être retiré de son rôle, même par lui-même', async () => {
      const response = await put(project.id, users.admin.id, token('admin'), { role: 'LECTEUR' });

      expect(response.status).toBe(409);
      expect(await roleOf('admin', project.id)).toBe('ADMIN');
    });

    it('des demandes simultanées ne peuvent jamais laisser un projet sans Admin', async () => {
      const racing = await createProject('course', 'admin');
      await prisma.membership.create({
        data: { utilisateurId: users.developer.id, projetId: racing.id, role: 'ADMIN' },
      });

      const responses = await Promise.all([
        put(racing.id, users.developer.id, token('admin'), { role: 'LECTEUR' }),
        put(racing.id, users.admin.id, token('developer'), { role: 'LECTEUR' }),
        put(racing.id, users.admin.id, token('admin'), { role: 'DEVELOPPEUR' }),
      ]);

      expect(responses.some((r) => r.status === 200)).toBe(true);
      expect(await prisma.membership.count({
        where: { projetId: racing.id, role: 'ADMIN' },
      })).toBeGreaterThanOrEqual(1);
    });
  });

  describe('fuite d’informations', () => {
    it('la réponse ne contient que utilisateurId et role', async () => {
      const response = await put(project.id, users.reader.id, token('admin'), { role: 'DEVELOPPEUR' });

      expect(response.status).toBe(200);
      expect(Object.keys(response.body).sort()).toEqual(['role', 'utilisateurId']);
      expect(JSON.stringify(response.body)).not.toContain('test-hash');
    });

    it('les erreurs ne contiennent ni trace d’exécution ni détail SQL', async () => {
      const response = await put(project.id, users.reader.id, token('outsider'), { role: 'ADMIN' });

      expect(JSON.stringify(response.body)).not.toMatch(/prisma|stack|at \w+ \(|SELECT|UPDATE/i);
    });
  });
});