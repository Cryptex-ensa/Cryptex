import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { loginRateLimit } from '../src/middlewares/login-rate-limit.js';

const { findUnique } = vi.hoisted(() => ({ findUnique: vi.fn() }));

vi.mock('../src/services/prisma.js', () => ({
  prisma: { user: { findUnique, create: vi.fn() } },
}));

import { app } from '../src/app.js';

const login = {
  email: 'ada@example.com',
  motDePasse: 'correct-horse-2026',
};
const user = {
  id: 'user-id',
  motDePasseHash: await bcrypt.hash(login.motDePasse, 4),
};

describe('POST /auth/login', () => {
  beforeEach(() => {
    loginRateLimit.resetKey('127.0.0.1');
    findUnique.mockReset().mockImplementation(async ({ where }) => (
      where.email === login.email ? user : null
    ));
  });

  it('returns a signed JWT with only the user id and a one-hour expiry', async () => {
    const response = await request(app).post('/auth/login').send(login);

    expect(response.status).toBe(200);
    expect(Object.keys(response.body)).toEqual(['jeton']);

    const payload = jwt.verify(response.body.jeton, env.JWT_SECRET, { algorithms: ['HS256'] });
    expect(payload.id).toBe(user.id);
    expect(payload.exp - payload.iat).toBe(60 * 60);
    expect(Object.keys(payload).sort()).toEqual(['exp', 'iat', 'id']);
    expect(findUnique).toHaveBeenCalledWith({
      where: { email: login.email },
      select: { id: true, motDePasseHash: true },
    });
  });

  it.each([
    ['unknown email', { ...login, email: 'unknown@example.com' }],
    ['wrong password', { ...login, motDePasse: 'incorrect-password' }],
  ])('returns the same 401 for %s', async (_label, body) => {
    const response = await request(app).post('/auth/login').send(body);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'REQUEST_ERROR', message: 'E-mail ou mot de passe incorrect.' },
    });
  });

  it.each([
    ['missing email', { motDePasse: login.motDePasse }],
    ['missing password', { email: login.email }],
    ['invalid email', { ...login, email: 'not-an-email' }],
    ['empty password', { ...login, motDePasse: '' }],
    ['password over bcrypt byte limit', { ...login, motDePasse: 'é'.repeat(37) }],
    ['unexpected field', { ...login, role: 'ADMIN' }],
  ])('rejects %s with 400 before accessing the user', async (_label, body) => {
    const response = await request(app).post('/auth/login').send(body);

    expect(response.status).toBe(400);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('does not count malformed login attempts toward the credential lockout', async () => {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const response = await request(app).post('/auth/login').send({ email: 'bad', motDePasse: '' });
      expect(response.status).toBe(400);
    }

    const response = await request(app).post('/auth/login').send({
      ...login,
      motDePasse: 'incorrect-password',
    });
    expect(response.status).toBe(401);
  });

  it('returns 429 after five failed credential attempts from the same IP', async () => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await request(app).post('/auth/login').send({
        ...login,
        motDePasse: 'incorrect-password',
      });
      expect(response.status).toBe(401);
    }

    const response = await request(app).post('/auth/login').send(login);
    expect(response.status).toBe(429);
    expect(response.body).toEqual({
      error: {
        code: 'TOO_MANY_ATTEMPTS',
        message: 'Trop de tentatives, réessayez dans quelques minutes.',
      },
    });
  });

  it('clears the failed-attempt count after a successful login', async () => {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const response = await request(app).post('/auth/login').send({
        ...login,
        motDePasse: 'incorrect-password',
      });
      expect(response.status).toBe(401);
    }

    expect((await request(app).post('/auth/login').send(login)).status).toBe(200);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await request(app).post('/auth/login').send({
        ...login,
        motDePasse: 'incorrect-password',
      });
      expect(response.status).toBe(401);
    }

    const response = await request(app).post('/auth/login').send(login);
    expect(response.status).toBe(429);
  });

  it('returns a generic 500 for Prisma failures', async () => {
    findUnique.mockRejectedValue(new Error('Sensitive database detail'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const response = await request(app).post('/auth/login').send(login);

      expect(response.status).toBe(500);
      expect(response.text).not.toContain('Sensitive database detail');
    } finally {
      log.mockRestore();
    }
  });
});
