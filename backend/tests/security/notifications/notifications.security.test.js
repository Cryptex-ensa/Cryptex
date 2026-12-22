import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('SECURITY - Les notifications des autres sont inaccessibles', () => {
  let owner; let intruder; let id;

  beforeAll(async () => {
    owner = await createActor('notif-owner');
    intruder = await createActor('notif-intruder');
    ({ id } = await prisma.notification.create({
      data: { utilisateurId: owner.id, type: 'ROLE_CHANGE', message: 'Privé' },
    }));
  });

  afterAll(async () => {
    await cleanup([], [owner.id, intruder.id]);
    await prisma.$disconnect();
  });

  it('401 sans jeton', async () => {
    expect((await request(app).get('/notifications')).status).toBe(401);
  });

  it('ne peut pas la lire', async () => {
    const response = await request(app).get('/notifications').set('Authorization', intruder.auth);
    expect(response.body).toEqual([]);
  });

  it('ne peut pas la modifier : 404, et elle reste non lue', async () => {
    const response = await request(app).patch(`/notifications/${id}`)
      .set('Authorization', intruder.auth).send({ lue: true });
    expect(response.status).toBe(404);
    await request(app).patch('/notifications').set('Authorization', intruder.auth);
    expect((await prisma.notification.findUnique({ where: { id } })).lue).toBe(false);
  });
});