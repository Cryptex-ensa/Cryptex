import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { cleanup } from '../../helpers/audit-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

// Parcours réel : serveur démarré, vraies requêtes HTTP, vraie base.
describe("E2E - Traçabilité d'un parcours complet", () => {
  const userIds = [];
  const projectIds = [];

  async function http(method, path, { token, body } = {}) {
    return fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }

  async function signUp(label) {
    const email = `e2e-audit-${label}-${randomUUID()}@example.com`;
    const registration = await http('POST', '/auth/register',
      { body: { nom: label, email, motDePasse: testPassword } });
    expect(registration.status).toBe(201);
    const { id } = await registration.json();
    userIds.push(id);
    const login = await http('POST', '/auth/login', { body: { email, motDePasse: testPassword } });
    expect(login.status).toBe(200);
    return { id, email, token: (await login.json()).jeton };
  }

  afterAll(async () => {
    await cleanup(projectIds, userIds);
    await prisma.$disconnect();
  });

  it('retrouve qui a fait quoi, dans le bon ordre', async () => {
    const admin = await signUp('admin');
    const reader = await signUp('reader');
    const project = await (await http('POST', '/projects',
      { token: admin.token, body: { nom: `E2E_AUDIT_${randomUUID()}` } })).json();
    projectIds.push(project.id);
    const base = `/projects/${project.id}`;
    const valeur = `PRIVE_${randomUUID()}`;

    await http('POST', `${base}/members`,
      { token: admin.token, body: { email: reader.email, role: 'LECTEUR' } });
    const secret = await (await http('POST', `${base}/secrets`,
      { token: admin.token, body: { nom: 'API_KEY', valeur, env: 'PROD' } })).json();
    const denied = await http('GET', `${base}/secrets/${secret.id}/reveal`, { token: reader.token });
    expect(denied.status).toBe(403);
    const revealed = await http('GET', `${base}/secrets/${secret.id}/reveal`, { token: admin.token });
    expect(revealed.status).toBe(200);

    const logs = await prisma.auditLog.findMany({
      where: { projetId: project.id }, orderBy: { dateHeure: 'asc' },
    });
    expect(logs.map((l) => [l.type, l.resultat, l.auteurId])).toEqual([
      ['CREATION_PROJET', 'REUSSI', admin.id],
      ['AJOUT_MEMBRE', 'REUSSI', admin.id],
      ['AJOUT_SECRET', 'REUSSI', admin.id],
      ['REVELATION_SECRET', 'REFUSE', reader.id],
      ['REVELATION_SECRET', 'REUSSI', admin.id],
    ]);
    expect(JSON.stringify(logs)).not.toContain(valeur);
  });
});