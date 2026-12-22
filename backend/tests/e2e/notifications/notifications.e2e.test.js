import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { testPassword } from '../../helpers/auth-test-data.js';
import { cleanup } from '../../helpers/audit-data.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Notifications', () => {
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
    const email = `e2e-notif-${label}-${randomUUID()}@example.com`;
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

  it('B est ajouté au projet de A, puis A modifie un secret : B est notifié', async () => {
    const a = await signUp('a');
    const b = await signUp('b');
    const project = await (await http('POST', '/projects',
      { token: a.token, body: { nom: `E2E_NOTIF_${randomUUID()}` } })).json();
    projectIds.push(project.id);
    const base = `/projects/${project.id}`;

    await http('POST', `${base}/members`,
      { token: a.token, body: { email: b.email, role: 'DEVELOPPEUR' } });
    const secret = await (await http('POST', `${base}/secrets`,
      { token: a.token, body: { nom: 'API_KEY', valeur: 'v1', env: 'DEV' } })).json();
    await http('PUT', `${base}/secrets/${secret.id}`, { token: a.token, body: { valeur: 'v2' } });

    const notifications = await (await http('GET', '/notifications', { token: b.token })).json();
    expect(notifications.map((n) => n.type)).toEqual(['SECRET_MODIFIE', 'AJOUT_AU_PROJET']);
  });
});