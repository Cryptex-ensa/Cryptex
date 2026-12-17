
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

describe('FUNCTIONAL - Ajouter un secret', () => {
  let user;
  let project;
  let token;

  const secretName = `API_KEY_${randomUUID()}`;
  const secretValue = `VERY_SECRET_${randomUUID()}`;

  beforeAll(async () => {
    await prisma.$connect();

    user = await prisma.user.create({
      data: {
        nom: 'Functional Secret User',
        email: `functional-${randomUUID()}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    token = jwt.sign(
      { id: user.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ nom: `Projet ${randomUUID()}` });

    expect(response.status).toBe(201);

    project = response.body;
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

  it('permet de créer un secret et de le retrouver dans la liste', async () => {
    const creation = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: secretName,
        valeur: secretValue,
        env: 'DEV',
      });

    expect(creation.status).toBe(201);
    expect(creation.body.nom).toBe(secretName);

    const liste = await request(app)
      .get(`/projects/${project.id}/secrets?env=DEV`)
      .set('Authorization', `Bearer ${token}`);

    expect(liste.status).toBe(200);

    const found = liste.body.secrets.find(
      (secret) => secret.nom === secretName
    );

    expect(found).toBeDefined();

    expect(liste.text).not.toContain(secretValue);
    expect(found).not.toHaveProperty('valeur');
    expect(found).not.toHaveProperty('valeurChiffree');
  });

  it('ne stocke jamais la clé de chiffrement dans les données du secret', async () => {
    const stored = await prisma.secret.findFirst({
      where: {
        projetId: project.id,
        nom: secretName,
        environnement: 'DEV',
      },
    });

    expect(stored).not.toBeNull();

    expect(stored.valeurChiffree)
      .not.toContain(env.ENCRYPTION_KEY.toString('base64'));

    expect(stored.iv)
      .not.toContain(env.ENCRYPTION_KEY.toString('base64'));

    expect(stored.tag)
      .not.toContain(env.ENCRYPTION_KEY.toString('base64'));
  });

  it('enregistre une valeur chiffrée en base', async () => {
    const stored = await prisma.secret.findFirst({
      where: {
        projetId: project.id,
        nom: secretName,
        environnement: 'DEV',
      },
    });

    expect(stored).not.toBeNull();

    expect(stored.valeurChiffree).not.toBe(secretValue);

    expect(stored.iv).toBeTruthy();
    expect(stored.tag).toBeTruthy();
  });

  it('enregistre la création dans le journal d’audit', async () => {
    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        cible: secretName,
        type: 'AJOUT_SECRET',
      },
    });

    expect(log).not.toBeNull();
    expect(log.auteurId).toBe(user.id);
    expect(log.resultat).toBe('REUSSI');

    expect(log.detail ?? '').not.toContain(secretValue);
    expect(log.cible).not.toContain(secretValue);
  });

  it('refuse de créer le même secret deux fois dans DEV', async () => {
    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: secretName,
        valeur: 'ANOTHER_VALUE',
        env: 'DEV',
      });

    expect(response.status).toBe(409);
  });

  it('autorise le même nom dans un autre environnement', async () => {
    const response = await request(app)
      .post(`/projects/${project.id}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        nom: secretName,
        valeur: 'TEST_VALUE',
        env: 'TEST',
      });

    expect(response.status).toBe(201);
  });
});
