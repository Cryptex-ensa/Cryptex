import { testPassword } from '../../helpers/auth-test-data.js';

import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../../../src/config/env.js';
import { resetLoginAttempts } from '../../../src/middlewares/login-rate-limit.js';

const { findUnique } = vi.hoisted(() => ({
  findUnique: vi.fn(),
}));

vi.mock('../../../src/services/prisma.js', () => ({
  prisma: {
    user: { findUnique, create: vi.fn() },
  },
}));

import { app } from '../../../src/app.js';

const password = testPassword;

let user;

describe('UNIT - Connexion', () => {
 beforeEach(async () => {
  resetLoginAttempts({ ip: '::ffff:127.0.0.1' });

  vi.clearAllMocks();

  user = {
    id: 'user-test-id',
    motDePasseHash: await bcrypt.hash(password, 4),
  };

  findUnique.mockResolvedValue(user);
});

  it('connecte un utilisateur avec des identifiants valides', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email: 'ada@example.com',
        motDePasse: password,
      });

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('jeton');
  });

  it('refuse un mot de passe incorrect', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email: 'ada@example.com',
        motDePasse: 'MauvaisMotDePasse',
      });

    expect(response.status).toBe(401);
  });

  it('refuse un utilisateur inexistant', async () => {
    findUnique.mockResolvedValue(null);

    const response = await request(app)
      .post('/auth/login')
      .send({
        email: 'inconnu@example.com',
        motDePasse: password,
      });

    expect(response.status).toBe(401);
  });


  it('refuse un email invalide', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'bad-email', motDePasse: password });

    expect(response.status).toBe(400);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('refuse un mot de passe vide', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'ada@example.com', motDePasse: '' });

    expect(response.status).toBe(400);
  });

  it('retourne un JWT signÃ© et valide', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'ada@example.com', motDePasse: password });

    const payload = jwt.verify(
      response.body.jeton,
      env.JWT_SECRET,
      { algorithms: ['HS256'] }
    );

    expect(payload.id).toBe(user.id);
  });

  it('expire le JWT aprÃ¨s une heure', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'ada@example.com', motDePasse: password });

    const payload = jwt.verify(response.body.jeton, env.JWT_SECRET);

    expect(payload.exp - payload.iat).toBe(3600);
  });
  it('utilise le mÃªme message pour un email inconnu et un mauvais mot de passe', async () => {
  findUnique
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(user);

  const unknown = await request(app)
    .post('/auth/login')
    .send({
      email: 'unknown@example.com',
      motDePasse: password,
    });

  const wrong = await request(app)
    .post('/auth/login')
    .send({
      email: 'ada@example.com',
      motDePasse: 'incorrect',
    });

  expect(unknown.status).toBe(401);
  expect(wrong.status).toBe(401);
  expect(unknown.body).toEqual(wrong.body);
});

  it('ne place pas le mot de passe dans le JWT', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email: 'ada@example.com', motDePasse: password });

    const payload = jwt.verify(response.body.jeton, env.JWT_SECRET);

    expect(payload).not.toHaveProperty('motDePasse');
    expect(payload).not.toHaveProperty('motDePasseHash');
  });
});

