
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { app } from '../../../src/app.js';
import { env } from '../../../src/config/env.js';
import { prisma } from '../../../src/services/prisma.js';

describe('FUNCTIONAL - Modifier un secret', () => {
  let user;
  let project;
  let token;
  let secret;

  const secretName = `UPDATE_${randomUUID()}`;
  const oldValue = `OLD_VALUE_${randomUUID()}`;
  const newValue = `NEW_VALUE_${randomUUID()}`;

  beforeAll(async () => {
    await prisma.$connect();

    user = await prisma.user.create({
      data: {
        nom: 'Functional Update User',
        email: `update-${randomUUID()}@example.com`,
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
      .send({ nom: `Projet Update ${randomUUID()}` });

    expect(projectResponse.status).toBe(201);
    project = projectResponse.body;

    const creation = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: secretName,
        valeur: oldValue,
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
      await prisma.notification.deleteMany({
        where: { utilisateurId: user.id },
      });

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

  it('modifie la valeur du secret', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: newValue });

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(secret.id);
    expect(response.body.nom).toBe(secretName);
    expect(response.body.env).toBe('DEV');
    expect(response.body.modifieLe).toBeDefined();
  });

  it('permet de retrouver la nouvelle valeur après modification', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.valeur).toBe(newValue);
    expect(response.body.valeur).not.toBe(oldValue);
  });

  it('enregistre la modification dans le journal d’audit', async () => {
    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        secretId: secret.id,
        type: 'MODIFICATION_SECRET',
        resultat: 'REUSSI',
      },
    });

    expect(log).not.toBeNull();
    expect(log.auteurId).toBe(user.id);
    expect(log.cible).toBe(secretName);
    expect(log.detail ?? '').not.toContain(newValue);
  });

  it('refuse une valeur vide', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${secret.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: '' });

    expect(response.status).toBe(400);
  });

  it('refuse la modification sans authentification', async () => {
    const response = await request(app)
      .put(`/projects/${project.id}/secrets/${secret.id}`)
      .send({ valeur: 'UNAUTHORIZED_VALUE' });

    expect(response.status).toBe(401);
  });
});
