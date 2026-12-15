
import { describe, it, expect, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../../src/config/env.js';
import { prisma } from '../../../src/services/prisma.js';

const API_URL = process.env.E2E_API_URL || 'http://127.0.0.1:3000';

describe('E2E - Parcours complet authentification', () => {
  const createdEmails = [];
  const password = 'REMOVED_TEST_PASSWORD';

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

  it('inscrit un utilisateur puis le connecte', async () => {
    const email = `e2e-${randomUUID()}@example.com`;
    createdEmails.push(email);

    // Étape 1 : inscription
    const registerResponse = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nom: 'E2E User',
        email,
        motDePasse: password,
      }),
    });

    expect(registerResponse.status).toBe(201);

    const registeredUser = await registerResponse.json();

    expect(registeredUser.email).toBe(email);
    expect(registeredUser.id).toBeDefined();

    // Étape 2 : vérifier la création en base
    const userInDatabase = await prisma.user.findUnique({
      where: { email },
    });

    expect(userInDatabase).not.toBeNull();
    expect(userInDatabase.id).toBe(registeredUser.id);

    // Étape 3 : connexion
    const loginResponse = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        motDePasse: password,
      }),
    });

    expect(loginResponse.status).toBe(200);

    const loginData = await loginResponse.json();

    expect(loginData.jeton).toBeDefined();

    // Étape 4 : vérification du JWT
    const payload = jwt.verify(
      loginData.jeton,
      env.JWT_SECRET,
      { algorithms: ['HS256'] },
    );

    expect(payload.id).toBe(registeredUser.id);
  });

  it('refuse une connexion avec un mauvais mot de passe', async () => {
    const email = `e2e-${randomUUID()}@example.com`;
    createdEmails.push(email);

    const registration = await fetch(`${API_URL}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nom: 'E2E Wrong Password',
        email,
        motDePasse: password,
      }),
    });

    expect(registration.status).toBe(201);

    const login = await fetch(`${API_URL}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        motDePasse: 'AutreMotDePasse-Incorrect-2026',
      }),
    });

    expect(login.status).toBe(401);
  });
});
