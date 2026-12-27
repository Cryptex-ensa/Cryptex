
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { env } from '../../../src/config/env.js';
import { resetLoginAttempts } from '../../../src/middlewares/login-rate-limit.js';
import { testPassword, uniqueEmail } from '../../helpers/auth-test-data.js';

describe('SECURITY - Connexion', () => {
  let email;

  const password = testPassword;
  const testIp = '::ffff:127.0.0.1';

  beforeEach(() => {
    resetLoginAttempts({ ip: testIp });
  });

  afterEach(() => {
    resetLoginAttempts({ ip: testIp });
  });

  beforeAll(async () => {
    await prisma.$connect();

    email = uniqueEmail();

    await prisma.user.create({
      data: {
        nom: 'Security Login User',
        email,
        motDePasseHash: await bcrypt.hash(password, 12),
      },
    });
  });

  afterAll(async () => {
    if (email) {
      await prisma.user.deleteMany({
        where: { email },
      });
    }

    await prisma.$disconnect();
  });

  it('utilise le même message pour un email inconnu et un mauvais mot de passe', async () => {
    const unknown = await request(app)
      .post('/auth/login')
      .send({
        email: uniqueEmail(),
        motDePasse: password,
      });

    const wrong = await request(app)
      .post('/auth/login')
      .send({
        email,
        motDePasse: 'wrong-password',
      });

    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('refuse un mot de passe dépassant 72 octets', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email,
        motDePasse: 'é'.repeat(37),
      });

    expect(response.status).toBe(400);
  });

  it('limite les tentatives de connexion incorrectes à cinq', async () => {
    resetLoginAttempts({ ip: testIp });

    for (let i = 0; i < 5; i++) {
      const response = await request(app)
        .post('/auth/login')
        .send({
          email,
          motDePasse: 'wrong-password',
        });

      expect(response.status).toBe(401);
    }

    const blocked = await request(app)
      .post('/auth/login')
      .send({
        email,
        motDePasse: password,
      });

    expect(blocked.status).toBe(429);

    resetLoginAttempts({ ip: testIp });
  });

  it('réinitialise le compteur après une connexion réussie', async () => {
    resetLoginAttempts({ ip: testIp });

    for (let i = 0; i < 4; i++) {
      await request(app)
        .post('/auth/login')
        .send({
          email,
          motDePasse: 'wrong-password',
        });
    }

    const success = await request(app)
      .post('/auth/login')
      .send({
        email,
        motDePasse: password,
      });

    expect(success.status).toBe(200);

    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/auth/login')
        .send({
          email,
          motDePasse: 'wrong-password',
        });
    }

    const blocked = await request(app)
      .post('/auth/login')
      .send({
        email,
        motDePasse: password,
      });

    expect(blocked.status).toBe(429);

    resetLoginAttempts({ ip: testIp });
  }, 10000);

  it('rejette un jeton signé avec un mauvais secret', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email,
        motDePasse: password,
      });

    expect(() =>
      jwt.verify(response.body.jeton, 'wrong-secret')
    ).toThrow();
  });

  it('utilise HS256 et expire le jeton après une heure', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email,
        motDePasse: password,
      });

    expect(response.status, JSON.stringify(response.body)).toBe(200);
    expect(response.body.jeton).toBeDefined();

    const payload = jwt.verify(
      response.body.jeton,
      env.JWT_SECRET,
      { algorithms: ['HS256'] }
    );

    expect(payload.exp - payload.iat).toBe(3600);
  });

  it('ne retourne jamais le hash dans la réponse', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email,
        motDePasse: password,
      });

    expect(response.text).not.toContain('motDePasseHash');
    expect(response.text).not.toContain(password);
  });
});
