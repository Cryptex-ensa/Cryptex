import { testPassword } from '../../helpers/auth-test-data.js';
//ces tests utilisent la base cryptex_test. Ils ne doivent pas Ãªtre
//  exÃ©cutÃ©s contre la base de dÃ©veloppement.


import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { env } from '../../../src/config/env.js';
import { uniqueEmail } from '../../helpers/auth-test-data.js';

describe('INTEGRATION - Connexion avec PostgreSQL', () => {
  let email;
  const password = testPassword;

  beforeAll(async () => {
    await prisma.$connect();

    email = uniqueEmail();

    await request(app)
      .post('/auth/register')
      .send({
        nom: 'Login Integration User',
        email,
        motDePasse: password,
      });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { startsWith: 'qa-' } },
    });
    await prisma.$disconnect();
  });

  it('connecte un utilisateur rÃ©ellement enregistrÃ©', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email, motDePasse: password });

    expect(response.status).toBe(200);
    expect(response.body.jeton).toBeDefined();
  });

  it('vÃ©rifie le JWT retournÃ©', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({ email, motDePasse: password });

    const decoded = jwt.verify(
      response.body.jeton,
      env.JWT_SECRET,
      { algorithms: ['HS256'] }
    );

    const user = await prisma.user.findUnique({
      where: { email },
    });

    expect(decoded.id).toBe(user.id);
  });

  it('refuse un mauvais mot de passe', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email,
        motDePasse: 'MauvaisMotDePasse',
      });

    expect(response.status).toBe(401);
  });

  it('refuse un utilisateur absent de PostgreSQL', async () => {
    const response = await request(app)
      .post('/auth/login')
      .send({
        email: 'absent@example.com',
        motDePasse: password,
      });

    expect(response.status).toBe(401);
  });
});

