import { testPassword } from '../../helpers/auth-test-data.js';
//Ces tests vÃ©rifient le comportement HTTP de l'application, notamment 
// les codes de statut, le format JSON et les erreurs produites par Express


import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';

const { findUnique, create } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
}));

vi.mock('../../../src/services/prisma.js', () => ({
  prisma: { user: { findUnique, create } },
}));

import { app } from '../../../src/app.js';

const data = {
  nom: 'Ada Lovelace',
  email: 'ada@example.com',
  motDePasse: testPassword,
};

describe('FUNCTIONAL - POST /auth/register', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findUnique.mockResolvedValue(null);
    create.mockImplementation(async ({ data }) => ({
      id: 'user-123',
      nom: data.nom,
      email: data.email,
    }));
  });

  it('retourne HTTP 201 pour une inscription rÃ©ussie', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send(data);

    expect(response.status).toBe(201);
    expect(response.headers['content-type']).toContain('application/json');
  });

  it('retourne HTTP 400 si les donnÃ©es sont invalides', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({ email: 'incorrect' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REQUEST_ERROR');
  });

  it('retourne HTTP 409 si le compte existe dÃ©jÃ ', async () => {
    findUnique.mockResolvedValue({ id: 'existing-user' });

    const response = await request(app)
      .post('/auth/register')
      .send(data);

    expect(response.status).toBe(409);
  });

  it('gÃ¨re un JSON mal formÃ©', async () => {
    const response = await request(app)
      .post('/auth/register')
      .set('Content-Type', 'application/json')
      .send('{invalid json');

    expect(response.status).toBe(400);
  });

  it('refuse une requÃªte avec un corps trop volumineux', async () => {
    const response = await request(app)
      .post('/auth/register')
      .set('Content-Type', 'application/json')
      .send({
        ...data,
        nom: 'A'.repeat(20000),
      });

    // express.json est configurÃ© avec une limite de 16 KB.
    expect(response.status).toBe(413);
  });

  it('ne rÃ©vÃ¨le pas les dÃ©tails internes de la base de donnÃ©es', async () => {
    create.mockRejectedValue(
      new Error('Internal database connection information')
    );

    const response = await request(app)
      .post('/auth/register')
      .send(data);

    expect(response.status).toBe(500);
    expect(response.text).not.toContain('Internal database');
  });
});

