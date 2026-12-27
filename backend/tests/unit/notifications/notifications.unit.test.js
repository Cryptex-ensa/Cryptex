import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../../../src/config/env.js';

const db = vi.hoisted(() => ({ notification: { findMany: vi.fn(), updateMany: vi.fn() } }));
vi.mock('../../../src/services/prisma.js', () => ({ prisma: db }));

import { app } from '../../../src/app.js';

const ID = '11111111-1111-4111-8111-111111111111';
const auth = `Bearer ${jwt.sign({ id: ID }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' })}`;

describe('UNIT - Routes des notifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.notification.findMany.mockResolvedValue([]);
  });

  it('ne lit que les notifications de la personne connectée', async () => {
    await request(app).get('/notifications?lue=false').set('Authorization', auth);
    expect(db.notification.findMany.mock.calls[0][0].where).toEqual({ utilisateurId: ID, lue: false });
  });

  it('répond 404 si aucune ligne ne lui appartient', async () => {
    db.notification.updateMany.mockResolvedValue({ count: 0 });
    const response = await request(app).patch(`/notifications/${ID}`)
      .set('Authorization', auth).send({ lue: true });
    expect(response.status).toBe(404);
  });

  it.each([{}, { lue: false }, { lue: 'true' }])('répond 400 pour le corps %o', async (body) => {
    const response = await request(app).patch(`/notifications/${ID}`)
      .set('Authorization', auth).send(body);
    expect(response.status).toBe(400);
    expect(db.notification.updateMany).not.toHaveBeenCalled();
  });
});