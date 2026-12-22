import { describe, it, expect, afterEach, vi } from 'vitest';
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
const NOW = new Date('2026-06-15T12:00:00.000Z');
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;

describe('UNIT - Limite des 7 jours (RG-36)', () => {
  afterEach(() => vi.useRealTimers());

  it.each([
    ['7 jours moins 1 seconde', SEVEN_DAYS - 1000, true],
    ['7 jours plus 1 seconde', SEVEN_DAYS + 1000, false],
  ])('%s', async (_label, age, visible) => {
    // On fige la date pour tester la limite à la seconde près.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    tx.project.findUnique.mockResolvedValue({ id: ID });
    tx.membership.findUnique.mockResolvedValue({ role: 'ADMIN' });
    tx.secret.findMany.mockResolvedValue([
      { id: ID, nom: 'API_KEY', dateModification: new Date(NOW.getTime() - age) },
    ]);
    const token = jwt.sign({ id: ID }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });

    const response = await request(app).get(`/projects/${ID}/secrets`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect('modifieLe' in response.body.secrets[0]).toBe(visible);
  });
});