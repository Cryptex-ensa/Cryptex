import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Parcours complet : quitter un projet', () => {
  const createdEmails = [];
  const createdProjectNames = [];

  let admin;
  let bob;
  let carol;
  let project;
  let secret;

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
    const email = `e2e-leave-${label}-${randomUUID()}@example.com`;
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

  const leave = (user) => api(`/projects/${project.id}/leave`, { method: 'POST', token: user.token });

  const addMember = (email, role) => api(`/projects/${project.id}/members`, {
    method: 'POST',
    token: admin.token,
    body: { email, role },
  });

  const projectIdsOf = async (user) => {
    const response = await api('/projects', { token: user.token });
    return response.body.map((p) => p.id);
  };

  beforeAll(async () => {
    admin = await registerAndLogin('admin');
    bob = await registerAndLogin('bob');
    carol = await registerAndLogin('carol');

    const name = `Projet E2E départ ${randomUUID()}`;
    createdProjectNames.push(name);

    const created = await api('/projects', { method: 'POST', token: admin.token, body: { nom: name } });
    expect(created.status).toBe(201);
    project = created.body;

    expect((await addMember(bob.email, 'DEVELOPPEUR')).status).toBe(201);
    expect((await addMember(carol.email, 'LECTEUR')).status).toBe(201);

    const createdSecret = await api(`/projects/${project.id}/secrets`, {
      method: 'POST',
      token: admin.token,
      body: { nom: 'DB_PASSWORD', valeur: 'valeur-e2e-secrete', env: 'DEV' },
    });
    expect(createdSecret.status).toBe(201);
    secret = createdSecret.body;

    // Bob révèle le secret : l'alerte devra le signaler quand il quittera le projet.
    const revealed = await api(`/projects/${project.id}/secrets/${secret.id}/reveal`, { token: bob.token });
    expect(revealed.status).toBe(200);
  });

  afterAll(async () => {
    try {
      const projects = await prisma.project.findMany({
        where: { nom: { in: createdProjectNames } },
        select: { id: true },
      });
      const projectIds = projects.map(({ id }) => id);

      if (projectIds.length > 0) {
        await prisma.alert.deleteMany({ where: { projetId: { in: projectIds } } });
        await prisma.auditLog.deleteMany({ where: { projetId: { in: projectIds } } });
        await prisma.secret.deleteMany({ where: { projetId: { in: projectIds } } });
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

  it('départ unique Admin refusé : message clair, le projet reste', async () => {
    const response = await leave(admin);

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe('Nommez un autre Admin avant de quitter le projet.');
    expect(await projectIdsOf(admin)).toContain(project.id);
  });

  it('départ membre normal : Bob (Développeur) quitte, le projet disparaît de sa liste', async () => {
    expect(await projectIdsOf(bob)).toContain(project.id);

    const response = await leave(bob);

    expect(response.status).toBe(204);
    expect(await projectIdsOf(bob)).not.toContain(project.id);

    const members = await api(`/projects/${project.id}/members`, { token: bob.token });
    expect(members.status).toBe(403);
  });

  it("l'alerte des secrets à changer contient le secret révélé par Bob", async () => {
    const alerts = await prisma.alert.findMany({
      where: { projetId: project.id, utilisateurId: bob.id },
      include: { secrets: true },
    });

    expect(alerts).toHaveLength(1);
    expect(alerts[0].secrets.map((s) => s.secretId)).toEqual([secret.id]);
  });

  it("départ d'un membre qui n'avait rien révélé : Carol quitte sans alerte", async () => {
    const response = await leave(carol);

    expect(response.status).toBe(204);
    expect(await prisma.alert.count({
      where: { projetId: project.id, utilisateurId: carol.id },
    })).toBe(0);
  });

  it("transfert : après avoir nommé Bob Admin, l'Admin d'origine peut partir, puis Bob est protégé", async () => {
    expect((await addMember(bob.email, 'ADMIN')).status).toBe(201);

    expect((await leave(admin)).status).toBe(204);
    expect(await projectIdsOf(admin)).not.toContain(project.id);

    const last = await leave(bob);
    expect(last.status).toBe(409);
    expect(await projectIdsOf(bob)).toContain(project.id);
  });

  it('le journal contient les trois départs réussis dans l’ordre', async () => {
    const logs = await prisma.auditLog.findMany({
      where: { projetId: project.id, type: 'DEPART_VOLONTAIRE' },
      orderBy: { dateHeure: 'asc' },
    });

    expect(logs.map((log) => [log.auteurId, log.resultat])).toEqual([
      [bob.id, 'REUSSI'],
      [carol.id, 'REUSSI'],
      [admin.id, 'REUSSI'],
    ]);
    expect(logs[0].detail).toBe('Rôle : DEVELOPPEUR');
  });
});