import { testPassword } from '../../helpers/auth-test-data.js';

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { uniqueEmail } from '../../helpers/auth-test-data.js';

describe('SECURITY - Inscription', () => {
  const createdEmails = [];
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    if (createdEmails.length > 0) {
      await prisma.user.deleteMany({
        where: {
          email: { in: createdEmails },
        },
      });
    }

    await prisma.$disconnect();
  });

  it('refuse une tentative de mass assignment du rÃ´le ADMIN', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'Attacker',
        email: uniqueEmail(),
        motDePasse: testPassword,
        role: 'ADMIN',
      });

    expect(response.status).toBe(400);
  });

  it('ne stocke pas le mot de passe en clair', async () => {
    const email = uniqueEmail();
    createdEmails.push(email);
    const password = testPassword;

    await request(app)
      .post('/auth/register')
      .send({
        nom: 'Security User',
        email,
        motDePasse: password,
      });

    const user = await prisma.user.findUnique({
      where: { email },
    });

    expect(user.motDePasseHash).not.toBe(password);
    expect(await bcrypt.compare(password, user.motDePasseHash)).toBe(true);
  });

  it('ne retourne pas de donnÃ©es sensibles', async () => {
    const email = uniqueEmail();
    createdEmails.push(email);
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'Security User',
        email,
        motDePasse: testPassword,
      });

    expect(response.body).not.toHaveProperty('motDePasse');
    expect(response.body).not.toHaveProperty('motDePasseHash');
    expect(response.body).not.toHaveProperty('role');
  });

  it('refuse une chaÃ®ne qui ressemble Ã  une injection SQL dans le champ email', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'SQL Attacker',
        email: "' OR 1=1 --",
        motDePasse: testPassword,
      });

    expect(response.status).toBe(400);
  });

  it('refuse un email de plus de 320 caractÃ¨res', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'Long Email',
        email: `${'a'.repeat(310)}@example.com`,
        motDePasse: testPassword,
      });

    expect(response.status).toBe(400);
  });

  it('refuse un mot de passe dÃ©passant 72 octets', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'Long Password',
        email: uniqueEmail(),
        motDePasse: 'Ã©'.repeat(37),
      });

    expect(response.status).toBe(400);
  });
});

