
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { app } from '../../../src/app.js';
import { env } from '../../../src/config/env.js';
import { prisma } from '../../../src/services/prisma.js';

describe('FUNCTIONAL - Supprimer un secret', () => {
  let user;
  let project;
  let token;
  let secret;

  const secretName = `DELETE_${randomUUID()}`;

  beforeAll(async () => {
    await prisma.$connect();

    user = await prisma.user.create({
      data: {
        nom: 'Functional Delete User',
        email: `delete-${randomUUID()}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    token = jwt.sign(
      { id: user.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' },
    );

    const projectResponse = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ nom: `Projet Delete ${randomUUID()}` });

    expect(projectResponse.status).toBe(201);
    project = projectResponse.body;

    const creation = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: secretName,
        valeur: `DELETE_VALUE_${randomUUID()}`,
        env: 'DEV',
      });

    expect(creation.status).toBe(201);

    secret = await prisma.secret.findFirst({
      where: {
        projetId: project.id,
        nom: secretName,
        environnement: 'DEV',
      },
    });

    expect(secret).not.toBeNull();
  });

  afterAll(async () => {
    if (project) {
      await prisma.auditLog.deleteMany({
        where: { projetId: project.id },
      });

      await prisma.secret.deleteMany({
        where: { projetId: project.id },
      });

      await prisma.membership.deleteMany({
        where: { projetId: project.id },
      });

      await prisma.project.deleteMany({
        where: { id: project.id },
      });
    }

    if (user) {
      await prisma.user.deleteMany({
        where: { id: user.id },
      });
    }

    await prisma.$disconnect();
  });

  it('supprime le secret et retourne HTTP 204', async () => {
    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(204);
    expect(response.text).toBe('');
  });

  it('supprime réellement le secret de la base de données', async () => {
    const deletedSecret = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(deletedSecret).toBeNull();
  });

  it('enregistre la suppression dans le journal d’audit', async () => {
    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        type: 'SUPPRESSION_SECRET',
        cible: secretName,
        resultat: 'REUSSI',
      },
    });

    expect(log).not.toBeNull();
    expect(log.auteurId).toBe(user.id);
  });

  it('retourne 404 si le secret a déjà été supprimé', async () => {
    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(404);
  });

  it('refuse la suppression sans authentification', async () => {
    const response = await request(app)
      .delete(`/projects/${project.id}/secrets/${secret.id}`);

    expect(response.status).toBe(401);
  });
});
