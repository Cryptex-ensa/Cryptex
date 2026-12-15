import { testPassword } from '../../helpers/auth-test-data.js';

import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

const { findUnique } = vi.hoisted(() => ({
  findUnique: vi.fn(),
}));

vi.mock('../../../src/services/prisma.js', () => ({
  prisma: { user: { findUnique, create: vi.fn() } },
}));

import { app } from '../../../src/app.js';

const password = testPassword;

describe('FUNCTIONAL - POST /auth/login', () => {
  beforeEach(async () => {
    vi.clearAllMocks();

    findUnique.mockResolvedValue({
      id: 'user-123',
      motDePasseHash: await bcrypt.hash(password, 4),
    });
  });

  it('retourne HTTP 200 et un jeton', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email: 'ada@example.com',
        motDePasse: password,
      });

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('jeton');
    expect(typeof response.body.jeton).toBe('string');
  });

  it('retourne HTTP 401 pour des identifiants incorrects', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email: 'ada@example.com',
        motDePasse: 'incorrect',
      });

    expect(response.status).toBe(401);
    expect(response.body.error.message)
      .toBe('E-mail ou mot de passe incorrect.');
  });

  it('retourne HTTP 400 si les donnÃ©es sont invalides', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'bad-email', motDePasse: '' });

    expect(response.status).toBe(400);
  });

  it('ne retourne aucune information sur le hash', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email: 'ada@example.com',
        motDePasse: password,
      });

    expect(response.body).not.toHaveProperty('motDePasseHash');
  });
});

