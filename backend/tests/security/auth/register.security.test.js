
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

  it('refuse une tentative de mass assignment du rôle ADMIN', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'Attacker',
        email: uniqueEmail(),
        motDePasse: 'REMOVED_TEST_PASSWORD',
        role: 'ADMIN',
      });

    expect(response.status).toBe(400);
  });

  it('ne stocke pas le mot de passe en clair', async () => {
    const email = uniqueEmail();
    createdEmails.push(email);
    const password = 'REMOVED_TEST_PASSWORD';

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

  it('ne retourne pas de données sensibles', async () => {
    const email = uniqueEmail();
    createdEmails.push(email);
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'Security User',
        email,
        motDePasse: 'REMOVED_TEST_PASSWORD',
      });

    expect(response.body).not.toHaveProperty('motDePasse');
    expect(response.body).not.toHaveProperty('motDePasseHash');
    expect(response.body).not.toHaveProperty('role');
  });

  it('refuse une chaîne qui ressemble à une injection SQL dans le champ email', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'SQL Attacker',
        email: "' OR 1=1 --",
        motDePasse: 'REMOVED_TEST_PASSWORD',
      });

    expect(response.status).toBe(400);
  });

  it('refuse un email de plus de 320 caractères', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'Long Email',
        email: `${'a'.repeat(310)}@example.com`,
        motDePasse: 'REMOVED_TEST_PASSWORD',
      });

    expect(response.status).toBe(400);
  });

  it('refuse un mot de passe dépassant 72 octets', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({
        nom: 'Long Password',
        email: uniqueEmail(),
        motDePasse: 'é'.repeat(37),
      });

    expect(response.status).toBe(400);
  });
});
