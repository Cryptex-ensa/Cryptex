import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));

vi.mock('../src/services/prisma.js', () => ({
  prisma: {
    membership: { findMany },
    user: { create: vi.fn(), findUnique: vi.fn() },
  },
}));

import { app } from '../src/app.js';

const userId = '4d538daa-bdd7-4e8c-8b8b-a4564c8d1111';
const token = jwt.sign({ id: userId }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });

describe('GET /projects', () => {
  beforeEach(() => {
    findMany.mockReset().mockResolvedValue([
      { role: 'ADMIN', projet: { id: 'project-1', nom: 'Cryptex' } },
      { role: 'LECTEUR', projet: { id: 'project-2', nom: 'Demo' } },
    ]);
  });

  it('returns only the authenticated user’s projects and their roles', async () => {
    const response = await request(app)
      .get('/projects')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      { id: 'project-1', nom: 'Cryptex', role: 'ADMIN' },
      { id: 'project-2', nom: 'Demo', role: 'LECTEUR' },
    ]);
    expect(findMany).toHaveBeenCalledWith({
      where: { utilisateurId: userId },
      select: { role: true, projet: { select: { id: true, nom: true } } },
    });
  });

  it('returns an empty array when the user has no projects', async () => {
    findMany.mockResolvedValue([]);

    const response = await request(app)
      .get('/projects')
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it.each([
    ['missing bearer token', undefined],
    ['malformed bearer token', 'Bearer invalid-token'],
    ['wrong signing secret', `Bearer ${jwt.sign({ id: userId }, 'wrong-secret', { algorithm: 'HS256' })}`],
    ['expired token', `Bearer ${jwt.sign({ id: userId }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: -1 })}`],
  ])('rejects %s with 401', async (_label, authorization) => {
    const req = request(app).get('/projects');
    if (authorization) req.set('Authorization', authorization);

    const response = await req;

    expect(response.status).toBe(401);
    expect(findMany).not.toHaveBeenCalled();
  });

  it('returns a generic 500 for Prisma failures', async () => {
    findMany.mockRejectedValue(new Error('Sensitive database details'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(500);
      expect(response.text).not.toContain('Sensitive database details');
    } finally {
      log.mockRestore();
    }
  });
});
