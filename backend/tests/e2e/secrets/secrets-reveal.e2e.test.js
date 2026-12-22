
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';

import { testPassword } from '../../helpers/auth-test-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Parcours complet rÃ©vÃ©lation dâ€™un secret', () => {
  let email;
  let token;
  let project;
  let secret;

  const secretName = `E2E_REVEAL_${randomUUID()}`;
  const secretValue = `E2E_SECRET_VALUE_${randomUUID()}`;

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
    email = `e2e-reveal-${randomUUID()}@example.com`;

    const registration = await post('/auth/register', {
      nom: 'E2E Reveal User',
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
    expect(token).toBeDefined();

    const projectResponse = await post(
      '/projects',
      { nom: `Projet E2E Reveal ${randomUUID()}` },
      token,
    );

    expect(projectResponse.status).toBe(201);
    project = await projectResponse.json();

    const creation = await post(
      `/projects/${project.id}/secrets`,
      {
        nom: secretName,
        valeur: secretValue,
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

  it('permet de rÃ©vÃ©ler un secret aprÃ¨s inscription et connexion', async () => {
    const response = await fetch(
      `${API_URL}/projects/${project.id}/secrets/${secret.id}/reveal`,
      {
        headers: { Authorization: `Bearer ${token}` },
      },
    );

    expect(response.status).toBe(200);

    const data = await response.json();

    expect(data.id).toBe(secret.id);
    expect(data.nom).toBe(secretName);
    expect(data.env).toBe('DEV');
    expect(data.valeur).toBe(secretValue);
  });

  it('enregistre la rÃ©vÃ©lation dans la base de donnÃ©es', async () => {
    const log = await prisma.auditLog.findFirst({
      where: {
        projetId: project.id,
        secretId: secret.id,
        type: 'REVELATION_SECRET',
        resultat: 'REUSSI',
      },
    });

    expect(log).not.toBeNull();
  });

  it('refuse la rÃ©vÃ©lation sans jeton', async () => {
    const response = await fetch(
      `${API_URL}/projects/${project.id}/secrets/${secret.id}/reveal`,
    );

    expect(response.status).toBe(401);
  });
});


