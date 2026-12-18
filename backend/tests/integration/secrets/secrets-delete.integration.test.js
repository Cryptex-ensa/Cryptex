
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
import { encryptSecret } from '../../../src/services/encryption.js';

describe('INTEGRATION - Supprimer un secret avec PostgreSQL', () => {
  let user;
  let project;
  let secret;
  let alert;
  let token;

  beforeAll(async () => {
    await prisma.$connect();

    user = await prisma.user.create({
      data: {
        nom: 'Delete Integration User',
        email: `delete-${randomUUID()}@example.com`,
        motDePasseHash: 'test-hash',
      },
    });

    token = jwt.sign(
      { id: user.id },
      env.JWT_SECRET,
      { algorithm: 'HS256', expiresIn: '1h' }
    );

    project = await prisma.project.create({
      data: {
        nom: `Delete Project ${randomUUID()}`,
        memberships: {
          create: {
            utilisateurId: user.id,
            role: 'ADMIN',
          },
        },
      },
    });

    secret = await prisma.secret.create({
      data: {
        projetId: project.id,
        nom: 'DATABASE_PASSWORD',
        environnement: 'DEV',
        ...encryptSecret('DeleteIntegrationSecret123!'),
      },
    });

    alert = await prisma.alert.create({
      data: {
        projetId: project.id,
        utilisateurId: user.id,
        secrets: {
          create: {
            secretId: secret.id,
          },
        },
      },
    });
  });

  afterAll(async () => {
    if (project) {
      await prisma.auditLog.deleteMany({
        where: { projetId: project.id },
      });

      await prisma.alert.deleteMany({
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
      await prisma.notification.deleteMany({
        where: { utilisateurId: user.id },
      });

      await prisma.user.delete({
        where: { id: user.id },
      });
    }

    await prisma.$disconnect();
  });

  
it('supprime le secret, ses associations et conserve le journal', async () => {
  const response = await request(app)
    .delete(`/projects/${project.id}/secrets/${secret.id}`)
    .set('Authorization', `Bearer ${token}`);

  expect(response.status).toBe(204);

  // 1. Vérifier la suppression du secret
  const deletedSecret = await prisma.secret.findUnique({
    where: { id: secret.id },
  });

  expect(deletedSecret).toBeNull();

  // 2. Vérifier la suppression de son association avec l'alerte
  const association = await prisma.alertSecret.findUnique({
    where: {
      alerteId_secretId: {
        alerteId: alert.id,
        secretId: secret.id,
      },
    },
  });

  expect(association).toBeNull();

  // 3. Vérifier la suppression de l'alerte devenue vide
  const remainingAlert = await prisma.alert.findUnique({
    where: { id: alert.id },
  });

  expect(remainingAlert).toBeNull();

  // 4. Vérifier la conservation de la trace d'audit
  const log = await prisma.auditLog.findFirst({
    where: {
      projetId: project.id,
      auteurId: user.id,
      type: 'SUPPRESSION_SECRET',
      cible: 'DATABASE_PASSWORD',
      resultat: 'REUSSI',
    },
  });

  expect(log).not.toBeNull();
  expect(log.secretId).toBeNull();
});

});
