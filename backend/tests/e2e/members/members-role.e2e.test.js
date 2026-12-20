import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Parcours complet : changer un rôle', () => {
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
    const email = `e2e-role-${label}-${randomUUID()}@example.com`;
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

    const { id } = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    return { email, id, token: login.body.jeton };
  }

  const changeRole = (caller, target, role) => api(`/projects/${project.id}/members/${target.id}`, {
    method: 'PUT',
    token: caller.token,
    body: { role },
  });

  const roleOf = async (user) => {
    const response = await api('/projects', { token: user.token });
    return response.body.find((p) => p.id === project.id)?.role;
  };

  beforeAll(async () => {
    admin = await registerAndLogin('admin');
    bob = await registerAndLogin('bob');
    carol = await registerAndLogin('carol');

    const name = `Projet E2E rôles ${randomUUID()}`;
    createdProjectNames.push(name);

    const created = await api('/projects', { method: 'POST', token: admin.token, body: { nom: name } });
    expect(created.status).toBe(201);
    project = created.body;

    for (const member of [bob, carol]) {
      const added = await api(`/projects/${project.id}/members`, {
        method: 'POST',
        token: admin.token,
        body: { email: member.email, role: 'LECTEUR' },
      });
      expect(added.status).toBe(201);
    }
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
        const users = await prisma.user.findMany({
          where: { email: { in: createdEmails } },
          select: { id: true },
        });
        await prisma.notification.deleteMany({ where: { utilisateurId: { in: users.map(({ id }) => id) } } });
        await prisma.user.deleteMany({ where: { email: { in: createdEmails } } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("changement valide : l'Admin passe Bob en Développeur et Bob voit son nouveau rôle", async () => {
    const response = await changeRole(admin, bob, 'DEVELOPPEUR');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ utilisateurId: bob.id, role: 'DEVELOPPEUR' });
    expect(await roleOf(bob)).toBe('DEVELOPPEUR');
  });

  it('non-Admin refusé : Bob (Développeur) ne peut pas changer le rôle de Carol', async () => {
    const response = await changeRole(bob, carol, 'ADMIN');

    expect(response.status).toBe(403);
    expect(await roleOf(carol)).toBe('LECTEUR');
  });

  it('rôle invalide : 400', async () => {
    const response = await changeRole(admin, carol, 'ROI');

    expect(response.status).toBe(400);
  });

  it('dernier Admin protégé : le seul Admin ne peut pas se rétrograder', async () => {
    const response = await changeRole(admin, admin, 'LECTEUR');

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe('Un projet doit toujours avoir au moins un Admin.');
    expect(await roleOf(admin)).toBe('ADMIN');
  });

  it("après avoir nommé Bob Admin, le premier Admin peut se rétrograder, puis Bob est protégé", async () => {
    expect((await changeRole(admin, bob, 'ADMIN')).status).toBe(200);
    expect((await changeRole(admin, admin, 'LECTEUR')).status).toBe(200);
    expect(await roleOf(admin)).toBe('LECTEUR');

    expect((await changeRole(bob, bob, 'LECTEUR')).status).toBe(409);
    expect(await roleOf(bob)).toBe('ADMIN');
  });

  it("le journal contient les changements réussis (avec ancien et nouveau rôle) et le refus", async () => {
    const logs = await prisma.auditLog.findMany({
      where: { projetId: project.id, type: 'CHANGEMENT_ROLE' },
      orderBy: { dateHeure: 'asc' },
    });

    expect(logs.map((log) => log.resultat)).toEqual(['REUSSI', 'REFUSE', 'REUSSI', 'REUSSI']);
    expect(logs[0].detail).toBe('Ancien rôle : LECTEUR → Nouveau rôle : DEVELOPPEUR');
  });

  it('Bob a reçu des notifications ROLE_CHANGE', async () => {
    const notifications = await prisma.notification.findMany({
      where: { utilisateurId: bob.id, type: 'ROLE_CHANGE' },
    });

    expect(notifications).toHaveLength(2);
    expect(notifications.every((n) => n.lue === false)).toBe(true);
  });
});