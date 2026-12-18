
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { app } from '../../../src/app.js';
import { env } from '../../../src/config/env.js';
import { prisma } from '../../../src/services/prisma.js';

describe('FUNCTIONAL - Révéler un secret', () => {
  let user;
  let project;
  let token;
  let secret;

  const secretName = `REVEAL_${randomUUID()}`;
  const secretValue = `SECRET_VALUE_${randomUUID()}`;

  beforeAll(async () => {
    await prisma.$connect();

    user = await prisma.user.create({
      data: {
        nom: 'Functional Reveal User',
        email: `reveal-${randomUUID()}@example.com`,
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
      .send({ nom: `Projet Reveal ${randomUUID()}` });

    expect(projectResponse.status).toBe(201);
    project = projectResponse.body;

    const creation = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: secretName,
        valeur: secretValue,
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

  it('révèle la valeur déchiffrée du secret à un membre autorisé', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.id).toBe(secret.id);
    expect(response.body.nom).toBe(secretName);
    expect(response.body.env).toBe('DEV');
    expect(response.body.valeur).toBe(secretValue);
  });

  it('ne retourne pas les données techniques de chiffrement', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).not.toHaveProperty('valeurChiffree');
    expect(response.body).not.toHaveProperty('iv');
    expect(response.body).not.toHaveProperty('tag');
  });

  it('enregistre la révélation réussie dans le journal d’audit', async () => {
    await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        secretId: secret.id,
        type: 'REVELATION_SECRET',
        resultat: 'REUSSI',
      },
    });

    expect(log).not.toBeNull();
    expect(log.auteurId).toBe(user.id);
    expect(log.cible).toBe(secretName);
  });

  it('refuse la révélation sans authentification', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${secret.id}/reveal`);

    expect(response.status).toBe(401);
  });

  it('retourne 404 pour un secret inexistant', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets/${randomUUID()}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(404);
  });
});
