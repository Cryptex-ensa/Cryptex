import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Parcours complet : retirer un membre', () => {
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
    const email = `e2e-remove-${label}-${randomUUID()}@example.com`;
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

  const removeMember = (caller, target) => api(`/projects/${project.id}/members/${target.id}`, {
    method: 'DELETE',
    token: caller.token,
  });

  const projectIdsOf = async (user) => {
    const response = await api('/projects', { token: user.token });
    return response.body.map((p) => p.id);
  };

  beforeAll(async () => {
    admin = await registerAndLogin('admin');
    bob = await registerAndLogin('bob');
    carol = await registerAndLogin('carol');

    const name = `Projet E2E retrait ${randomUUID()}`;
    createdProjectNames.push(name);

    const created = await api('/projects', { method: 'POST', token: admin.token, body: { nom: name } });
    expect(created.status).toBe(201);
    project = created.body;

    for (const [member, role] of [[bob, 'DEVELOPPEUR'], [carol, 'LECTEUR']]) {
      const added = await api(`/projects/${project.id}/members`, {
        method: 'POST',
        token: admin.token,
        body: { email: member.email, role },
      });
      expect(added.status).toBe(201);
    }

    const createdSecret = await api(`/projects/${project.id}/secrets`, {
      method: 'POST',
      token: admin.token,
      body: { nom: 'DB_PASSWORD', valeur: 'valeur-e2e-secrete', env: 'DEV' },
    });
    expect(createdSecret.status).toBe(201);
    secret = createdSecret.body;

    // Bob révèle le secret : c'est ce que l'alerte devra signaler après son retrait.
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

  it('non-Admin refusé : Carol (Lecteur) ne peut pas retirer Bob', async () => {
    const response = await removeMember(carol, bob);

    expect(response.status).toBe(403);
    expect(await projectIdsOf(bob)).toContain(project.id);
  });

  it("retrait valide : l'Admin retire Bob (204) et Bob perd l'accès", async () => {
    expect(await projectIdsOf(bob)).toContain(project.id);

    const response = await removeMember(admin, bob);

    expect(response.status).toBe(204);
    expect(await projectIdsOf(bob)).not.toContain(project.id);

    const members = await api(`/projects/${project.id}/members`, { token: bob.token });
    expect(members.status).toBe(403);
  });

  it("l'alerte des secrets à changer a été déclenchée avec le secret révélé par Bob", async () => {
    const alerts = await prisma.alert.findMany({
      where: { projetId: project.id, utilisateurId: bob.id },
      include: { secrets: true },
    });

    expect(alerts).toHaveLength(1);
    expect(alerts[0].secrets.map((s) => s.secretId)).toEqual([secret.id]);
  });

  it('cas limite : retirer le dernier membre non-Admin laisse l’Admin seul, qui ne peut pas partir', async () => {
    expect((await removeMember(admin, carol)).status).toBe(204);
    expect(await prisma.membership.count({ where: { projetId: project.id } })).toBe(1);

    const response = await removeMember(admin, admin);

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe('Un projet doit toujours avoir au moins un Admin.');
    expect(await projectIdsOf(admin)).toContain(project.id);
  });

  it("le journal contient le refus puis les deux retraits réussis, et l'alerte de Carol est vide", async () => {
    const logs = await prisma.auditLog.findMany({
      where: { projetId: project.id, type: 'RETRAIT_MEMBRE' },
      orderBy: { dateHeure: 'asc' },
    });
    expect(logs.map((log) => log.resultat)).toEqual(['REFUSE', 'REUSSI', 'REUSSI']);

    const carolAlerts = await prisma.alert.findMany({
      where: { projetId: project.id, utilisateurId: carol.id },
      include: { secrets: true },
    });
    expect(carolAlerts).toHaveLength(1);
    expect(carolAlerts[0].secrets).toHaveLength(0);
  });
});