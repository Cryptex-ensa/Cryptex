
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { testPassword } from '../../helpers/auth-test-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Parcours complet suppression dâ€™un secret', () => {
  let email;
  let token;
  let project;
  let secret;

  const secretName = `E2E_DELETE_${randomUUID()}`;

  async function post(path, body, authToken) {
    return fetch(`${API_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(body),
    });
  }

  beforeAll(async () => {
    email = `e2e-delete-${randomUUID()}@example.com`;

    const registration = await post('/auth/register', {
      nom: 'E2E Delete User',
      email,
      motDePasse: testPassword,
    });

    expect(registration.status).toBe(201);

    const login = await post('/auth/login', {
      email,
      motDePasse: testPassword,
    });

    expect(login.status).toBe(200);
    token = (await login.json()).jeton;

    const projectResponse = await post(
      '/projects',
      { nom: `Projet E2E Delete ${randomUUID()}` },
      token,
    );

    expect(projectResponse.status).toBe(201);
    project = await projectResponse.json();

    const creation = await post(
      `/projects/${project.id}/secrets`,
      {
        nom: secretName,
        valeur: `E2E_DELETE_VALUE_${randomUUID()}`,
        env: 'DEV',
      },
      token,
    );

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

    if (email) {
      await prisma.user.deleteMany({
        where: { email },
      });
    }

    await prisma.$disconnect();
  });

  it('supprime le secret via lâ€™API et retourne HTTP 204', async () => {
    const response = await fetch(
      `${API_URL}/projects/${project.id}/secrets/${secret.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      },
    );

    expect(response.status).toBe(204);
  });

  it('vÃ©rifie que le secret nâ€™existe plus en base', async () => {
    const deletedSecret = await prisma.secret.findUnique({
      where: { id: secret.id },
    });

    expect(deletedSecret).toBeNull();
  });

  it('enregistre la suppression dans le journal dâ€™audit', async () => {
    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        type: 'SUPPRESSION_SECRET',
        cible: secretName,
        resultat: 'REUSSI',
      },
    });

    expect(log).not.toBeNull();
  });

  it('retourne HTTP 404 lors dâ€™une deuxiÃ¨me suppression', async () => {
    const response = await fetch(
      `${API_URL}/projects/${project.id}/secrets/${secret.id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      },
    );

    expect(response.status).toBe(404);
  });
});


