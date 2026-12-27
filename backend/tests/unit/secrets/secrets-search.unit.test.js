import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../../../src/config/env.js';

const tx = vi.hoisted(() => ({
  project: { findUnique: vi.fn() },
  membership: { findUnique: vi.fn() },
  secret: { findMany: vi.fn() },
}));
vi.mock('../../../src/services/prisma.js', () => ({
  prisma: { $transaction: (callback) => callback(tx) },
}));

import { app } from '../../../src/app.js';

const ID = '11111111-1111-4111-8111-111111111111';
const token = jwt.sign({ id: ID }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
const search = (query) => request(app).get(`/projects/${ID}/secrets${query}`)
  .set('Authorization', `Bearer ${token}`);

describe('UNIT - Construction de la recherche', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.project.findUnique.mockResolvedValue({ id: ID });
    tx.membership.findUnique.mockResolvedValue({ role: 'LECTEUR' });
    tx.secret.findMany.mockResolvedValue([]);
  });

  it('cherche sur le nom seulement, sans la casse ni les espaces autour', async () => {
    await search('?env=DEV&q=%20api%20');
    const [args] = tx.secret.findMany.mock.calls[0];
    expect(args.where).toEqual({
      projetId: ID,
      environnement: 'DEV',
      nom: { contains: 'api', mode: 'insensitive' },
    });
  });

  it("n'ajoute aucun filtre de nom si la recherche est vide", async () => {
    await search('?q=%20%20');
    const [args] = tx.secret.findMany.mock.calls[0];
    expect(args.where).not.toHaveProperty('nom');
  });
});