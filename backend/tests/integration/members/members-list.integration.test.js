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

describe('INTEGRATION - Liste des membres avec PostgreSQL', () => {
  const prefix = `int-list-${randomUUID()}`;
  const createdUserIds = [];
  const createdProjectIds = [];

  let admin;
  let reader;
  let outsider;
  let project;
  let otherProject;

  const token = (userId) => jwt.sign(
    { id: userId },
    env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' },
  );

  async function createUser(label) {
    const user = await prisma.user.create({
      data: {
        nom: `List ${label}`,
        email: `${prefix}-${label}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });
    createdUserIds.push(user.id);
    return user;
  }

  async function createProject(userId, nom) {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token(userId)}`)
      .send({ nom });
    expect(response.status).toBe(201);
    createdProjectIds.push(response.body.id);
    return response.body;
  }

  const list = (projectId, userId) => request(app)
    .get(`/projects/${projectId}/members`)
    .set('Authorization', `Bearer ${token(userId)}`);

  beforeAll(async () => {
    await prisma.$connect();

    admin = await createUser('admin');
    reader = await createUser('reader');
    outsider = await createUser('outsider');

    project = await createProject(admin.id, `${prefix}-projet`);
    otherProject = await createProject(outsider.id, `${prefix}-autre`);

    // Ajout par l'API : la liste reflète exactement ce que l'endpoint d'ajout a écrit.
    const added = await request(app)
      .post(`/projects/${project.id}/members`)
      .set('Authorization', `Bearer ${token(admin.id)}`)
      .send({ email: reader.email, role: 'LECTEUR' });
    expect(added.status).toBe(201);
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

  it('liste le créateur (Admin) puis le membre ajouté, dans l’ordre d’ajout', async () => {
    const response = await list(project.id, admin.id);

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('ADMIN');
    expect(response.body.members).toEqual([
      { id: admin.id, nom: admin.nom, email: admin.email, role: 'ADMIN' },
      { id: reader.id, nom: reader.nom, email: reader.email, role: 'LECTEUR' },
    ]);
  });

  it('un Lecteur voit la même liste avec son propre rôle', async () => {
    const response = await list(project.id, reader.id);

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('LECTEUR');
    expect(response.body.members).toHaveLength(2);
  });

  it("ne mélange pas les membres de deux projets", async () => {
    const response = await list(otherProject.id, outsider.id);

    expect(response.status).toBe(200);
    expect(response.body.members.map((m) => m.id)).toEqual([outsider.id]);
  });

  it("refuse un non-membre (403) et écrit un refus dans le journal", async () => {
    const response = await list(project.id, outsider.id);

    expect(response.status).toBe(403);

    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        auteurId: outsider.id,
        type: 'ACCES_PROJET',
        resultat: 'REFUSE',
      },
    });
    expect(log).not.toBeNull();
  });

  it("refuse (403) un projet qui n'existe pas", async () => {
    const response = await list(randomUUID(), admin.id);

    expect(response.status).toBe(403);
  });
});