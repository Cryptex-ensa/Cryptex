import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Parcours complet : liste des membres', () => {
  const createdEmails = [];
  const createdProjectNames = [];

  let admin;
  let bob;
  let carol;
  let project;

  async function api(path, { method = 'GET', token, body } = {}) {
    const response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json().catch(() => ({}));
    return { status: response.status, body: data };
  }

  async function registerAndLogin(label) {
    const email = `e2e-list-${label}-${randomUUID()}@example.com`;
    createdEmails.push(email);

    const registration = await api('/auth/register', {
      method: 'POST',
      body: { nom: `E2E ${label}`, email, motDePasse: testPassword },
    });
    expect(registration.status).toBe(201);

    const login = await api('/auth/login', {
      method: 'POST',
      body: { email, motDePasse: testPassword },
    });
    expect(login.status).toBe(200);

    return { email, token: login.body.jeton };
  }

  beforeAll(async () => {
    admin = await registerAndLogin('admin');
    bob = await registerAndLogin('bob');
    carol = await registerAndLogin('carol');

    const name = `Projet E2E liste membres ${randomUUID()}`;
    createdProjectNames.push(name);

    const created = await api('/projects', { method: 'POST', token: admin.token, body: { nom: name } });
    expect(created.status).toBe(201);
    project = created.body;
  });

  afterAll(async () => {
    try {
      const projects = await prisma.project.findMany({
        where: { nom: { in: createdProjectNames } },
        select: { id: true },
      });
      const projectIds = projects.map(({ id }) => id);

      if (projectIds.length > 0) {
        await prisma.auditLog.deleteMany({ where: { projetId: { in: projectIds } } });
        await prisma.membership.deleteMany({ where: { projetId: { in: projectIds } } });
        await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
      }

      if (createdEmails.length > 0) {
        await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("la liste ne contient que le créateur au départ", async () => {
    const response = await api(`/projects/${project.id}/members`, { token: admin.token });

    expect(response.status).toBe(200);
    expect(response.body.members.map((m) => m.email)).toEqual([admin.email]);
  });

  it('après un ajout, la liste contient le nouveau membre avec son rôle', async () => {
    const added = await api(`/projects/${project.id}/members`, {
      method: 'POST',
      token: admin.token,
      body: { email: bob.email, role: 'LECTEUR' },
    });
    expect(added.status).toBe(201);

    const response = await api(`/projects/${project.id}/members`, { token: admin.token });

    expect(response.body.members.map((m) => [m.email, m.role])).toEqual([
      [admin.email, 'ADMIN'],
      [bob.email, 'LECTEUR'],
    ]);
  });

  it('Bob, devenu membre, peut consulter la liste ; Carol non', async () => {
    const asBob = await api(`/projects/${project.id}/members`, { token: bob.token });
    expect(asBob.status).toBe(200);
    expect(asBob.body.role).toBe('LECTEUR');

    const asCarol = await api(`/projects/${project.id}/members`, { token: carol.token });
    expect(asCarol.status).toBe(403);
  });
});