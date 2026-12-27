import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { cleanup } from '../../helpers/audit-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Filtrer le journal', () => {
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

  it('REVELATION_SECRET + PROD : uniquement les révélations en PROD', async () => {
    const email = `e2e-filtre-${randomUUID()}@example.com`;
    const registration = await http('POST', '/auth/register',
      { body: { nom: 'Filtre', email, motDePasse: testPassword } });
    userIds.push((await registration.json()).id);
    const login = await http('POST', '/auth/login', { body: { email, motDePasse: testPassword } });
    const token = (await login.json()).jeton;

    const project = await (await http('POST', '/projects',
      { token, body: { nom: `E2E_FILTRE_${randomUUID()}` } })).json();
    projectIds.push(project.id);
    const base = `/projects/${project.id}`;

    for (const env of ['DEV', 'PROD']) {
      const secret = await (await http('POST', `${base}/secrets`,
        { token, body: { nom: `${env}_KEY`, valeur: 'fictive', env } })).json();
      await http('GET', `${base}/secrets/${secret.id}/reveal`, { token });
    }

    const response = await http('GET', `${base}/audit?type=REVELATION_SECRET&env=PROD`, { token });
    expect(response.status).toBe(200);
    const { actions, total } = await response.json();
    expect(total).toBe(1);
    expect(actions[0]).toMatchObject({
      type: 'REVELATION_SECRET', environnement: 'PROD', cible: 'PROD_KEY',
    });
  });
});