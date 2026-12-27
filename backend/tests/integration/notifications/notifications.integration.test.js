import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('INTEGRATION - Notifications avec PostgreSQL', () => {
  let admin; let member; let projectId;
  const call = (actor, method, path, body) => {
    const req = request(app)[method](path).set('Authorization', actor.auth);
    return body ? req.send(body) : req;
  };
  const listOf = async (actor, query = '') => (await call(actor, 'get', `/notifications${query}`)).body;

  beforeAll(async () => {
    admin = await createActor('notif-admin');
    member = await createActor('notif-member');
    projectId = (await call(admin, 'post', '/projects', { nom: `NOTIF_${randomUUID()}` })).body.id;
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id, member.id]);
    await prisma.$disconnect();
  });

  it('AJOUT_AU_PROJET : le membre ajouté est notifié', async () => {
    const added = await call(admin, 'post', `/projects/${projectId}/members`,
      { email: member.email, role: 'DEVELOPPEUR' });
    expect(added.status).toBe(201);
    expect(await listOf(member)).toEqual([expect.objectContaining({ type: 'AJOUT_AU_PROJET', lue: false })]);
  });

  it('marque une notification puis toutes comme lues', async () => {
    await call(admin, 'put', `/projects/${projectId}/members/${member.id}`, { role: 'LECTEUR' });
    const [latest, first] = await listOf(member);
    expect([latest.type, first.type]).toEqual(['ROLE_CHANGE', 'AJOUT_AU_PROJET']);

    expect((await call(member, 'patch', `/notifications/${first.id}`, { lue: true })).status).toBe(200);
    expect((await listOf(member, '?lue=false')).map((n) => n.id)).toEqual([latest.id]);

    expect((await call(member, 'patch', '/notifications')).status).toBe(204);
    expect(await listOf(member, '?lue=false')).toEqual([]);
  });

  it('SECRETS_A_CHANGER : les Admins sont notifiés au départ d’un membre', async () => {
    const secret = await call(admin, 'post', `/projects/${projectId}/secrets`,
      { nom: 'API_KEY', valeur: 'fictive', env: 'DEV' });
    await call(admin, 'put', `/projects/${projectId}/members/${member.id}`, { role: 'DEVELOPPEUR' });
    await call(member, 'get', `/projects/${projectId}/secrets/${secret.body.id}/reveal`);
    expect((await call(member, 'post', `/projects/${projectId}/leave`)).status).toBe(204);

    const types = (await listOf(admin)).map((n) => n.type);
    expect(types).toContain('SECRETS_A_CHANGER');
  });
});