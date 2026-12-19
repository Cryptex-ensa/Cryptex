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

describe('SECURITY - Liste des membres', () => {
  const prefix = `sec-list-${randomUUID()}`;
  const createdUserIds = [];
  const createdProjectIds = [];

  let owner;
  let outsider;
  let project;

  const token = (userId, secret = env.JWT_SECRET, options = {}) => jwt.sign(
    { id: userId },
    secret,
    { algorithm: 'HS256', expiresIn: '1h', ...options },
  );

  async function createUser(label) {
    const user = await prisma.user.create({
      data: {
        nom: `Security ${label}`,
        email: `${prefix}-${label}@example.com`,
        motDePasseHash: 'hash-qui-ne-doit-jamais-sortir',
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  beforeAll(async () => {
    await prisma.$connect();

    owner = await createUser('owner');
    outsider = await createUser('outsider');

    const created = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token(owner.id)}`)
      .send({ nom: `${prefix}-projet` });
    expect(created.status).toBe(201);
    project = created.body;
    createdProjectIds.push(project.id);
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

  it('refuse une requête sans jeton', async () => {
    const response = await request(app).get(`/projects/${project.id}/members`);

    expect(response.status).toBe(401);
  });

  it('refuse un jeton signé avec une autre clé', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/members`)
      .set('Authorization', `Bearer ${token(owner.id, 'une-autre-cle-secrete-de-32-caracteres-minimum')}`);

    expect(response.status).toBe(401);
  });

  it('refuse un jeton expiré', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/members`)
      .set('Authorization', `Bearer ${token(owner.id, env.JWT_SECRET, { expiresIn: '-1h' })}`);

    expect(response.status).toBe(401);
  });

  it("refuse un non-membre : il ne voit ni les noms ni les e-mails (IDOR)", async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/members`)
      .set('Authorization', `Bearer ${token(outsider.id)}`);

    expect(response.status).toBe(403);
    expect(JSON.stringify(response.body)).not.toContain(owner.email);
    expect(JSON.stringify(response.body)).not.toContain(owner.nom);
  });

  it('renvoie la même réponse pour un projet inexistant et un projet étranger', async () => {
    const unknown = await request(app)
      .get(`/projects/${randomUUID()}/members`)
      .set('Authorization', `Bearer ${token(outsider.id)}`);
    const foreign = await request(app)
      .get(`/projects/${project.id}/members`)
      .set('Authorization', `Bearer ${token(outsider.id)}`);

    expect(unknown.status).toBe(foreign.status);
    expect(unknown.body).toEqual(foreign.body);
  });

  it("ne divulgue jamais le hash du mot de passe d'un membre", async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/members`)
      .set('Authorization', `Bearer ${token(owner.id)}`);

    expect(response.status).toBe(200);
    expect(JSON.stringify(response.body)).not.toContain('hash-qui-ne-doit-jamais-sortir');
    expect(Object.keys(response.body.members[0]).sort()).toEqual(['email', 'id', 'nom', 'role']);
  });

  it("rejette un identifiant de projet piégé", async () => {
    const response = await request(app)
      .get("/projects/1'%20OR%20'1'='1/members")
      .set('Authorization', `Bearer ${token(owner.id)}`);

    expect(response.status).toBe(400);
  });
});