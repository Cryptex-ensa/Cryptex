
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

// 409 représente un conflit, par exemple un e-mail déjà utilisé.
// 400 représente des données invalides.
// 500 représente une erreur interne.

const { findUnique, create } = vi.hoisted(() => ({
  findUnique: vi.fn(),
  create: vi.fn(),
}));

//remplace Prisma : on ne contacte pas PostgreSQL.
vi.mock('../../../src/services/prisma.js', () => ({ 
  prisma: {
    user: { findUnique, create },
  },
}));

import { app } from '../../../src/app.js';

const validUser = {
  nom: 'Ada Lovelace',
  email: 'ada@example.com',
  motDePasse: 'REMOVED_TEST_PASSWORD',
};

describe('UNIT - Inscription', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findUnique.mockResolvedValue(null);  //simule un e-mail inexistant.
    create.mockImplementation(async ({ data }) => ({ //simule la création d'un utilisateur.
      id: 'test-user-id',
      nom: data.nom,
      email: data.email,
    }));
  });

  it('accepte une inscription valide', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send(validUser);

    expect(response.status).toBe(201);
    expect(response.body.email).toBe(validUser.email);
    expect(create).toHaveBeenCalledOnce();
  });

  it('refuse un nom vide', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({ ...validUser, nom: '   ' });

    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('refuse un email invalide', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({ ...validUser, email: 'adresse-invalide' });

    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('refuse un mot de passe trop court', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({ ...validUser, motDePasse: 'court' });

    expect(response.status).toBe(400);
  });

  it('normalise l email avant enregistrement', async () => {
    await request(app)
      .post('/auth/register')
      .send({ ...validUser, email: ' ADA@EXAMPLE.COM ' });

    expect(create.mock.calls[0][0].data.email)
      .toBe('ada@example.com');
  });

  it('enregistre un hash bcrypt et non le mot de passe original', async () => {
    await request(app).post('/auth/register').send(validUser);

    const hash = create.mock.calls[0][0].data.motDePasseHash;

    expect(hash).not.toBe(validUser.motDePasse);
    //vérifie que le hash correspond au mot de passe
    expect(await bcrypt.compare(validUser.motDePasse, hash)).toBe(true);
  });

  it('refuse un email déjà utilisé', async () => {
    findUnique.mockResolvedValue({ id: 'existing-id' });

    const response = await request(app)
      .post('/auth/register')
      .send(validUser);

    expect(response.status).toBe(409);
    expect(create).not.toHaveBeenCalled();
  });

  it('ne retourne jamais le hash du mot de passe', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send(validUser);

    expect(response.body).not.toHaveProperty('motDePasseHash');
    expect(response.body).not.toHaveProperty('motDePasse');
  });

  it('refuse les propriétés supplémentaires', async () => {
    const response = await request(app)
      .post('/auth/register')
      .send({ ...validUser, role: 'ADMIN' });

    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('transforme une erreur inattendue en erreur 500 générique', async () => {
    create.mockRejectedValue(new Error('Database internal detail'));

    const response = await request(app)
      .post('/auth/register')
      .send(validUser);

    expect(response.status).toBe(500);
    expect(response.text).not.toContain('Database internal detail');
  });
});
