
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

describe('INTEGRATION - Consultation des secrets avec PostgreSQL', () => {
  let user;
  let outsider;
  let project;
  let token;
  let outsiderToken;

  const prefix = `LIST_${randomUUID()}`;

  beforeAll(async () => {
    await prisma.$connect();

    user = await prisma.user.create({
      data: {
        nom: 'Secrets List User',
        email: `${prefix}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    outsider = await prisma.user.create({
      data: {
        nom: 'Secrets List Outsider',
        email: `outsider_${prefix}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    token = jwt.sign(
      { id: user.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    outsiderToken = jwt.sign(
      { id: outsider.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ nom: prefix });

    expect(response.status).toBe(201);
    project = response.body;

    const now = new Date();

    await prisma.secret.createMany({
      data: [
        {
          projetId: project.id,
          nom: `${prefix}_ALPHA`,
          environnement: 'DEV',
          valeurChiffree: 'encrypted-alpha',
          iv: 'iv-alpha',
          tag: 'tag-alpha',
          dateModification: now,
        },
        {
          projetId: project.id,
          nom: `${prefix}_BETA`,
          environnement: 'TEST',
          valeurChiffree: 'encrypted-beta',
          iv: 'iv-beta',
          tag: 'tag-beta',
          dateModification: new Date(
            Date.now() - 10 * 24 * 60 * 60 * 1000
          ),
        },
        {
          projetId: project.id,
          nom: `${prefix}_GAMMA`,
          environnement: 'PROD',
          valeurChiffree: 'encrypted-gamma',
          iv: 'iv-gamma',
          tag: 'tag-gamma',
          dateModification: null,
        },
      ],
    });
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

    if (user || outsider) {
      await prisma.user.deleteMany({
        where: {
          id: {
            in: [user?.id, outsider?.id].filter(Boolean),
          },
        },
      });
    }

    await prisma.$disconnect();
  });

  it('retourne les secrets du projet avec les informations autorisées', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.role).toBe('ADMIN');
    expect(response.body.secrets).toHaveLength(3);

    expect(response.body.secrets[0].nom).toBe(`${prefix}_ALPHA`);
    expect(response.body.secrets[0].modifieLe).toBeTruthy();

    expect(response.body.secrets[1].nom).toBe(`${prefix}_BETA`);
    expect(response.body.secrets[1]).not.toHaveProperty('modifieLe');

    expect(response.body.secrets[2].nom).toBe(`${prefix}_GAMMA`);
    expect(response.body.secrets[2]).not.toHaveProperty('modifieLe');

    expect(response.body.secrets[0]).not.toHaveProperty('valeurChiffree');
    expect(response.body.secrets[0]).not.toHaveProperty('iv');
    expect(response.body.secrets[0]).not.toHaveProperty('tag');
  });

  it('filtre les secrets par environnement', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets?env=DEV`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.secrets).toHaveLength(1);
    expect(response.body.secrets[0].nom).toBe(`${prefix}_ALPHA`);
  });

  it('filtre les secrets par nom sans tenir compte de la casse', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets?q=${prefix.toLowerCase()}_alpha`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.secrets).toHaveLength(1);
    expect(response.body.secrets[0].nom).toBe(`${prefix}_ALPHA`);
  });

  it('combine le filtre par environnement et la recherche par nom', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets?env=TEST&q=${prefix}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.secrets).toHaveLength(1);
    expect(response.body.secrets[0].nom).toBe(`${prefix}_BETA`);
  });

  it('rejette un identifiant de projet invalide', async () => {
    const response = await request(app)
      .get('/projects/invalid-id/secrets')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(400);
  });

  it('rejette un environnement invalide', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets?env=INVALID`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(400);
  });

  it('rejette une recherche trop longue', async () => {
    const search = 'A'.repeat(161);

    const response = await request(app)
      .get(`/projects/${project.id}/secrets`)
      .query({ q: search })
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(400);
  });

  it('refuse l’accès à un projet inexistant', async () => {
    const response = await request(app)
      .get(`/projects/${randomUUID()}/secrets`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
  });

  it('refuse un utilisateur non membre et enregistre le refus dans le journal', async () => {
    const response = await request(app)
      .get(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${outsiderToken}`);

    expect(response.status).toBe(403);

    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        auteurId: outsider.id,
        type: 'ACCES_PROJET',
        cible: 'Liste des secrets',
        resultat: 'REFUSE',
      },
    });

    expect(log).not.toBeNull();
  });
});
