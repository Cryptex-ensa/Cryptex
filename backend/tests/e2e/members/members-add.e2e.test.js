import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Parcours complet : ajouter un membre', () => {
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
    const email = `e2e-member-${label}-${randomUUID()}@example.com`;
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

    const name = `Projet E2E membres ${randomUUID()}`;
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

  it('un nouveau compte ne voit aucun projet (RG-11)', async () => {
    const response = await api('/projects', { token: bob.token });

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it('refuse un rôle invalide', async () => {
    const response = await api(`/projects/${project.id}/members`, {
      method: 'POST',
      token: admin.token,
      body: { email: bob.email, role: 'ROI' },
    });

    expect(response.status).toBe(400);
  });

  it('refuse un e-mail sans compte avec le message attendu', async () => {
    const response = await api(`/projects/${project.id}/members`, {
      method: 'POST',
      token: admin.token,
      body: { email: `personne-${randomUUID()}@example.com`, role: 'LECTEUR' },
    });

    expect(response.status).toBe(404);
    expect(response.body.error.message).toBe('Aucun compte avec cet e-mail.');
  });

  it("l'Admin ajoute Bob comme Développeur et Bob voit le projet", async () => {
    const added = await api(`/projects/${project.id}/members`, {
      method: 'POST',
      token: admin.token,
      body: { email: bob.email, role: 'DEVELOPPEUR' },
    });

    expect(added.status).toBe(201);
    expect(added.body.email).toBe(bob.email);
    expect(added.body.role).toBe('DEVELOPPEUR');

    const projects = await api('/projects', { token: bob.token });
    expect(projects.body).toContainEqual({ id: project.id, nom: project.nom, role: 'DEVELOPPEUR' });
  });

  it('Bob (Développeur) ne peut pas ajouter Carol', async () => {
    const response = await api(`/projects/${project.id}/members`, {
      method: 'POST',
      token: bob.token,
      body: { email: carol.email, role: 'LECTEUR' },
    });

    expect(response.status).toBe(403);

    const projects = await api('/projects', { token: carol.token });
    expect(projects.body).toEqual([]);
  });

  it("l'ajout est bien enregistré dans le journal d'audit", async () => {
    const logs = await prisma.auditLog.findMany({
      where: { projetId: project.id, type: 'AJOUT_MEMBRE' },
      orderBy: { dateHeure: 'asc' },
    });

    expect(logs.map((log) => log.resultat)).toEqual(['REUSSI', 'REFUSE']);
  });
    it('refuse d’ajouter une seconde fois Bob (409) et son rôle reste inchangé', async () => {
    const response = await api(`/projects/${project.id}/members`, {
      method: 'POST',
      token: admin.token,
      body: { email: bob.email, role: 'ADMIN' },
    });

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe('Cet utilisateur est déjà membre du projet.');

    const projects = await api('/projects', { token: bob.token });
    expect(projects.body.find((p) => p.id === project.id).role).toBe('DEVELOPPEUR');
  });

});