import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { cleanup } from '../../helpers/audit-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Consultation du journal', () => {
  const userIds = [];
  const projectIds = [];

  const http = (method, path, { token, body } = {}) => fetch(`${API_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });

  async function signUp(label) {
    const email = `e2e-consult-${label}-${randomUUID()}@example.com`;
    const registration = await http('POST', '/auth/register',
      { body: { nom: label, email, motDePasse: testPassword } });
    userIds.push((await registration.json()).id);
    const login = await http('POST', '/auth/login', { body: { email, motDePasse: testPassword } });
    return { email, token: (await login.json()).jeton };
  }

  afterAll(async () => {
    await cleanup(projectIds, userIds);
    await prisma.$disconnect();
  });

  it('un ADMIN voit ses actions réelles, un DÉVELOPPEUR est refusé', async () => {
    const admin = await signUp('admin');
    const dev = await signUp('dev');
    const project = await (await http('POST', '/projects',
      { token: admin.token, body: { nom: `E2E_CONSULT_${randomUUID()}` } })).json();
    projectIds.push(project.id);
    await http('POST', `/projects/${project.id}/members`,
      { token: admin.token, body: { email: dev.email, role: 'DEVELOPPEUR' } });

    const denied = await http('GET', `/projects/${project.id}/audit`, { token: dev.token });
    expect(denied.status).toBe(403);

    const response = await http('GET', `/projects/${project.id}/audit`, { token: admin.token });
    expect(response.status).toBe(200);
    const { actions } = await response.json();
    expect(actions.map((a) => [a.type, a.resultat])).toEqual([
      ['CONSULTATION_JOURNAL', 'REFUSE'],
      ['AJOUT_MEMBRE', 'REUSSI'],
      ['CREATION_PROJET', 'REUSSI'],
    ]);
  });
});