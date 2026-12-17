
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Parcours complet Projects', () => {
  const createdEmails = [];
  const createdProjectNames = [];

  let tokenUserA;
  let tokenUserB;
  let projectName;

  async function registerAndLogin(nom) {
    const email = `e2e-project-${randomUUID()}@example.com`;
    createdEmails.push(email);

    const registration = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nom,
        email,
        motDePasse: testPassword,
      }),
    });

    expect(registration.status).toBe(201);

    const login = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        motDePasse: testPassword,
      }),
    });

    expect(login.status).toBe(200);

    const loginData = await login.json();
    expect(loginData.jeton).toBeDefined();

    return loginData.jeton;
  }

  beforeAll(async () => {
    tokenUserA = await registerAndLogin('E2E Project User A');
    tokenUserB = await registerAndLogin('E2E Project User B');

    projectName = `Projet E2E ${randomUUID()}`;
    createdProjectNames.push(projectName);
  });

  afterAll(async () => {
    try {
      if (createdProjectNames.length > 0) {
        // 1. Retrouver les projets créés pendant les tests.
        const projects = await prisma.project.findMany({
          where: {
            nom: { in: createdProjectNames },
          },
          select: {
            id: true,
          },
        });

        const projectIds = projects.map((project) => project.id);

        if (projectIds.length > 0) {
          // 2. Supprimer les journaux d'audit liés aux projets.
          await prisma.auditLog.deleteMany({
            where: {
              projetId: { in: projectIds },
            },
          });

          // 3. Supprimer les adhésions liées aux projets.
          await prisma.membership.deleteMany({
            where: {
              projetId: { in: projectIds },
            },
          });

          // 4. Supprimer les projets.
          await prisma.project.deleteMany({
            where: {
              id: { in: projectIds },
            },
          });
        }
      }

      // 5. Supprimer les utilisateurs créés pour les tests.
      if (createdEmails.length > 0) {
        await prisma.user.deleteMany({
          where: {
            email: { in: createdEmails },
          },
        });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it('permet à un utilisateur de créer un projet', async () => {
    const response = await fetch(`${API_URL}/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenUserA}`,
      },
      body: JSON.stringify({
        nom: projectName,
      }),
    });

    expect(response.status).toBe(201);

    const project = await response.json();

    expect(project.id).toBeDefined();
    expect(project.nom).toBe(projectName);
  });

  it('permet à un utilisateur de consulter ses projets', async () => {
    const response = await fetch(`${API_URL}/projects`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenUserA}`,
      },
    });

    expect(response.status).toBe(200);

    const projects = await response.json();

    expect(Array.isArray(projects)).toBe(true);
    expect(projects.some((project) => project.nom === projectName)).toBe(true);
  });

  it('empêche un utilisateur de voir les projets d’un autre utilisateur', async () => {
    const response = await fetch(`${API_URL}/projects`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${tokenUserB}`,
      },
    });

    expect(response.status).toBe(200);

    const projects = await response.json();

    expect(Array.isArray(projects)).toBe(true);
    expect(projects.some((project) => project.nom === projectName)).toBe(false);
  });

  it('refuse la consultation des projets sans authentification', async () => {
    const response = await fetch(`${API_URL}/projects`, {
      method: 'GET',
    });

    expect(response.status).toBe(401);
  });

  it('refuse la création d’un projet avec des données invalides', async () => {
    const response = await fetch(`${API_URL}/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tokenUserA}`,
      },
      body: JSON.stringify({}),
    });

    expect(response.status).toBe(400);
  });
});
