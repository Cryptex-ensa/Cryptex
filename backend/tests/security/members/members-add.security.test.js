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

describe('SECURITY - Ajouter un membre', () => {
  const prefix = `sec-member-${randomUUID()}`;
  const createdUserIds = [];
  const createdProjectIds = [];

  let admin;
  let developer;
  let reader;
  let outsider;
  let victim;
  let project;
  let otherProject;

  let adminToken;
  let developerToken;
  let readerToken;
  let outsiderToken;

  const sign = (userId, secret = env.JWT_SECRET, options = {}) => jwt.sign(
    { id: userId },
    secret,
    { algorithm: 'HS256', expiresIn: '1h', ...options },
  );

  async function createUser(label) {
    const user = await prisma.user.create({
      data: {
        nom: `Security ${label}`,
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

  const add = (projectId, bearer, body) => request(app)
    .post(`/projects/${projectId}/members`)
    .set('Authorization', `Bearer ${bearer}`)
    .send(body);

  const membershipOf = (userId, projectId) => prisma.membership.findUnique({
    where: { utilisateurId_projetId: { utilisateurId: userId, projetId: projectId } },
  });

  beforeAll(async () => {
    await prisma.$connect();

    admin = await createUser('admin');
    developer = await createUser('developer');
    reader = await createUser('reader');
    outsider = await createUser('outsider');
    victim = await createUser('victim');

    adminToken = sign(admin.id);
    developerToken = sign(developer.id);
    readerToken = sign(reader.id);
    outsiderToken = sign(outsider.id);

    project = await createProject(adminToken, `${prefix}-projet`);
    otherProject = await createProject(sign(victim.id), `${prefix}-projet-prive`);

    await prisma.membership.createMany({
      data: [
        { utilisateurId: developer.id, projetId: project.id, role: 'DEVELOPPEUR' },
        { utilisateurId: reader.id, projetId: project.id, role: 'LECTEUR' },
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
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }

    await prisma.$disconnect();
  });

  describe('authentification', () => {
    const body = () => ({ email: victim.email, role: 'LECTEUR' });

    it('refuse une requête sans jeton', async () => {
      const response = await request(app)
        .post(`/projects/${project.id}/members`)
        .send(body());

      expect(response.status).toBe(401);
    });

    it('refuse un jeton signé avec une autre clé', async () => {
      const response = await add(project.id, sign(admin.id, 'une-autre-cle-secrete-de-32-caracteres-minimum'), body());

      expect(response.status).toBe(401);
    });

    it('refuse un jeton expiré', async () => {
      const response = await add(project.id, sign(admin.id, env.JWT_SECRET, { expiresIn: '-1h' }), body());

      expect(response.status).toBe(401);
    });

    it('refuse un jeton sans algorithme (alg=none)', async () => {
      const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const payload = Buffer.from(JSON.stringify({ id: admin.id })).toString('base64url');

      const response = await add(project.id, `${header}.${payload}.`, body());

      expect(response.status).toBe(401);
    });

    it('ne crée aucune adhésion après ces refus', async () => {
      expect(await membershipOf(victim.id, project.id)).toBeNull();
    });
  });

  describe('contrôle des droits (RG-09, RG-13)', () => {
    it("un Développeur ne peut pas s'ajouter comme Admin (élévation de privilèges)", async () => {
      const response = await add(project.id, developerToken, {
        email: developer.email,
        role: 'ADMIN',
      });

      expect(response.status).toBe(403);
      expect((await membershipOf(developer.id, project.id)).role).toBe('DEVELOPPEUR');
    });

    it('un Lecteur ne peut pas ajouter quelqu’un', async () => {
      const response = await add(project.id, readerToken, {
        email: victim.email,
        role: 'LECTEUR',
      });

      expect(response.status).toBe(403);
      expect(await membershipOf(victim.id, project.id)).toBeNull();
    });

    it("un inconnu du projet ne peut pas s'y ajouter lui-même", async () => {
      const response = await add(project.id, outsiderToken, {
        email: outsider.email,
        role: 'ADMIN',
      });

      expect(response.status).toBe(403);
      expect(await membershipOf(outsider.id, project.id)).toBeNull();
    });

    it("être Admin d'un projet ne donne aucun droit sur un autre projet (IDOR)", async () => {
      const response = await add(otherProject.id, adminToken, {
        email: admin.email,
        role: 'ADMIN',
      });

      expect(response.status).toBe(403);
      expect(await membershipOf(admin.id, otherProject.id)).toBeNull();
    });

    it("renvoie la même réponse 403 pour un projet inexistant et un projet dont on n'est pas membre", async () => {
      const unknown = await add(randomUUID(), outsiderToken, { email: victim.email, role: 'LECTEUR' });
      const foreign = await add(project.id, outsiderToken, { email: victim.email, role: 'LECTEUR' });

      expect(unknown.status).toBe(403);
      expect(foreign.status).toBe(403);
      expect(unknown.body.error.message).toBe(foreign.body.error.message);
    });

    it("n'indique pas si un compte existe à une personne sans droit (pas d'énumération)", async () => {
      const existing = await add(project.id, developerToken, { email: victim.email, role: 'LECTEUR' });
      const missing = await add(project.id, developerToken, { email: `${prefix}-fantome@example.com`, role: 'LECTEUR' });

      expect(existing.status).toBe(403);
      expect(missing.status).toBe(403);
      expect(existing.body).toEqual(missing.body);
    });

    it('journalise chaque tentative refusée (RG-28)', async () => {
      const refusals = await prisma.auditLog.count({
        where: {
          projetId: project.id,
          type: 'AJOUT_MEMBRE',
          resultat: 'REFUSE',
        },
      });

      expect(refusals).toBeGreaterThanOrEqual(5);
    });
  });

  describe('entrées malveillantes', () => {
    it.each([
      ["injection SQL dans l'e-mail", { email: "x'; DROP TABLE membres;--@example.com", role: 'LECTEUR' }],
      ['injection SQL dans le rôle', { email: 'a@example.com', role: "LECTEUR'; DROP TABLE membres;--" }],
      ['balise script dans l’e-mail', { email: '<script>alert(1)</script>@example.com', role: 'LECTEUR' }],
      ['objet à la place du rôle (NoSQL / Prisma)', { email: 'a@example.com', role: { not: 'x' } }],
      ["objet à la place de l'e-mail (filtre Prisma)", { email: { contains: '' }, role: 'LECTEUR' }],
      ['tableau à la place du rôle', { email: 'a@example.com', role: ['ADMIN'] }],
    ])('rejette : %s', async (_label, payload) => {
      const response = await add(project.id, adminToken, payload);

      expect(response.status).toBe(400);
    });

    it("rejette l'assignation de masse (champ utilisateurId ou id en trop)", async () => {
      const response = await add(project.id, adminToken, {
        email: victim.email,
        role: 'LECTEUR',
        utilisateurId: outsider.id,
      });

      expect(response.status).toBe(400);
      expect(await membershipOf(outsider.id, project.id)).toBeNull();
      expect(await membershipOf(victim.id, project.id)).toBeNull();
    });

    it("rejette un identifiant de projet qui n'est pas un UUID (chemin piégé)", async () => {
      const response = await add("1'%20OR%20'1'='1", adminToken, { email: victim.email, role: 'LECTEUR' });

      expect(response.status).toBe(400);
    });

    it('rejette un corps de plus de 16 Ko', async () => {
      const response = await add(project.id, adminToken, {
        email: victim.email,
        role: 'LECTEUR',
        remplissage: 'x'.repeat(20_000),
      });

      expect(response.status).toBe(413);
    });
  });

  describe('fuite d’informations', () => {
    it('ne renvoie jamais le hash du mot de passe', async () => {
      const response = await add(project.id, adminToken, { email: victim.email, role: 'LECTEUR' });

      expect(response.status).toBe(201);
      expect(Object.keys(response.body).sort()).toEqual(['email', 'id', 'nom', 'role']);
      expect(JSON.stringify(response.body)).not.toContain('test-hash');
    });

    it('les erreurs ne contiennent ni trace d’exécution ni détail SQL', async () => {
      const response = await add(project.id, outsiderToken, { email: victim.email, role: 'LECTEUR' });

      const text = JSON.stringify(response.body);
      expect(text).not.toMatch(/prisma|stack|at \w+ \(|SELECT|INSERT/i);
    });
  });
    describe('doublons et auto-attribution', () => {
    it("un Admin ne peut pas se rétrograder en se ré-ajoutant avec un autre rôle (RG-10)", async () => {
      const response = await add(project.id, adminToken, { email: admin.email, role: 'LECTEUR' });

      expect(response.status).toBe(409);
      expect((await membershipOf(admin.id, project.id)).role).toBe('ADMIN');
    });

    it('un ajout répété ne modifie pas le rôle existant', async () => {
      const response = await add(project.id, adminToken, { email: victim.email, role: 'ADMIN' });

      expect(response.status).toBe(409);
      expect((await membershipOf(victim.id, project.id)).role).toBe('LECTEUR');
    });

    it('un non-Admin reçoit 403 (et non 409) : il ne peut pas deviner qui est membre', async () => {
      const response = await add(project.id, developerToken, { email: reader.email, role: 'LECTEUR' });

      expect(response.status).toBe(403);
    });

    it('des ajouts simultanés ne créent jamais de doublon', async () => {
      const racer = await createUser('course');

      const responses = await Promise.all(
        Array.from({ length: 3 }, () => add(project.id, adminToken, { email: racer.email, role: 'LECTEUR' })),
      );

      expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
      expect(responses.filter((r) => r.status === 409)).toHaveLength(2);
      expect(await prisma.membership.count({
        where: { utilisateurId: racer.id, projetId: project.id },
      })).toBe(1);
    });
  });
});