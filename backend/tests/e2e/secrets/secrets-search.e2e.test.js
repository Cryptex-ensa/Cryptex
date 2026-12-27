import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { cleanup } from '../../helpers/audit-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Recherche d’un secret', () => {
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

  afterAll(async () => {
    await cleanup(projectIds, userIds);
    await prisma.$disconnect();
  });

  it('retrouve un secret ajouté, sans tenir compte de la casse', async () => {
    const email = `e2e-search-${randomUUID()}@example.com`;
    const registration = await http('POST', '/auth/register',
      { body: { nom: 'Search', email, motDePasse: testPassword } });
    userIds.push((await registration.json()).id);
    const login = await http('POST', '/auth/login', { body: { email, motDePasse: testPassword } });
    const token = (await login.json()).jeton;

    const project = await (await http('POST', '/projects',
      { token, body: { nom: `E2E_SEARCH_${randomUUID()}` } })).json();
    projectIds.push(project.id);
    await http('POST', `/projects/${project.id}/secrets`,
      { token, body: { nom: 'STRIPE_KEY', valeur: 'fictive', env: 'DEV' } });

    const response = await http('GET', `/projects/${project.id}/secrets?env=DEV&q=stripe`, { token });
    expect(response.status).toBe(200);
    const { secrets } = await response.json();
    expect(secrets.map((s) => s.nom)).toEqual(['STRIPE_KEY']);
  });
});