import { testPassword } from '../../helpers/auth-test-data.js';

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { uniqueEmail } from '../../helpers/auth-test-data.js';

describe('INTEGRATION - Inscription avec PostgreSQL', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { startsWith: 'qa-' } },
    });
    await prisma.$disconnect();
  });

  it('enregistre rÃ©ellement un utilisateur dans PostgreSQL', async () => {
    const email = uniqueEmail();

    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'Integration User',
        email,
        motDePasse: testPassword,
      });

    expect(response.status).toBe(201);

    const user = await prisma.user.findUnique({
      where: { email },
    });

    expect(user).not.toBeNull();
    expect(user.email).toBe(email);
    expect(user.nom).toBe('Integration User');
  });

  it('stocke un hash bcrypt et jamais le mot de passe brut', async () => {
    const email = uniqueEmail();
    const password = testPassword;

    await request(app)
      .post('/auth/register')
      .send({
        nom: 'Hash User',
        email,
        motDePasse: password,
      });

    const user = await prisma.user.findUnique({
      where: { email },
    });

    expect(user.motDePasseHash).not.toBe(password);
    expect(await bcrypt.compare(password, user.motDePasseHash)).toBe(true);
  });

  it('empÃªche deux inscriptions avec le mÃªme email', async () => {
    const email = uniqueEmail();

    const payload = {
      nom: 'Duplicate User',
      email,
      motDePasse: testPassword,
    };

    const first = await request(app)
      .post('/auth/register')
      .send(payload);

    const second = await request(app)
      .post('/auth/register')
      .send(payload);

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);

    const count = await prisma.user.count({
      where: { email },
    });

    expect(count).toBe(1);
  });

  it('gÃ¨re deux inscriptions concurrentes avec le mÃªme email', async () => {
    const email = uniqueEmail();

    const payload = {
      nom: 'Concurrent User',
      email,
      motDePasse: testPassword,
    };

    const responses = await Promise.all([
      request(app).post('/auth/register').send(payload),
      request(app).post('/auth/register').send(payload),
    ]);

    expect(responses.map((r) => r.status).sort())
      .toEqual([201, 409]);

    const count = await prisma.user.count({
      where: { email },
    });

    expect(count).toBe(1);
  });
});

