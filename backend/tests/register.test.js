import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';

const { create, findUnique } = vi.hoisted(() => ({ create: vi.fn(), findUnique: vi.fn() }));

vi.mock('../src/services/prisma.js', () => ({
  prisma: { user: { create, findUnique } },
}));

import { app } from '../src/app.js';

const registration = {
  nom: 'Ada Lovelace',
  email: 'ada@example.com',
  motDePasse: 'correct-horse-2026',
};

describe('POST /auth/register', () => {
  beforeEach(() => {
    create.mockReset();
    findUnique.mockReset().mockResolvedValue(null);
    create.mockImplementation(async ({ data, select }) => ({
      id: 'user-id',
      nom: data.nom,
      email: data.email,
      ...(select.motDePasseHash ? { motDePasseHash: data.motDePasseHash } : {}),
    }));
  });

  it('creates an account with a bcrypt hash and returns only public fields', async () => {
    const response = await request(app).post('/auth/register').send(registration);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ id: 'user-id', nom: registration.nom, email: registration.email });
    expect(JSON.stringify(response.body)).not.toContain(registration.motDePasse);

    const createArgs = create.mock.calls[0][0];
    const { motDePasseHash } = createArgs.data;
    expect(motDePasseHash).not.toBe(registration.motDePasse);
    expect(await bcrypt.compare(registration.motDePasse, motDePasseHash)).toBe(true);
    expect(createArgs.select).toEqual({ id: true, nom: true, email: true });
  });

  it('normalizes the email before persistence', async () => {
    await request(app).post('/auth/register').send({
      ...registration,
      email: '  ADA@Example.COM  ',
    });

    expect(create.mock.calls[0][0].data.email).toBe('ada@example.com');
  });

  it('accepts a password exactly at bcrypt’s 72-byte limit', async () => {
    const motDePasse = 'é'.repeat(36);

    const response = await request(app).post('/auth/register').send({ ...registration, motDePasse });

    expect(response.status).toBe(201);
    expect(await bcrypt.compare(motDePasse, create.mock.calls[0][0].data.motDePasseHash)).toBe(true);
  });

  it.each([
    ['empty name', { ...registration, nom: '   ' }],
    ['empty email', { ...registration, email: ' ' }],
    ['empty password', { ...registration, motDePasse: '' }],
  ])('rejects %s', async (_label, body) => {
    const response = await request(app).post('/auth/register').send(body);

    expect(response.status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it('returns a safe 400 for malformed JSON', async () => {
    const response = await request(app)
      .post('/auth/register')
      .set('Content-Type', 'application/json')
      .send('{');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REQUEST_ERROR');
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['missing name', { email: registration.email, motDePasse: registration.motDePasse }],
    ['missing email', { nom: registration.nom, motDePasse: registration.motDePasse }],
    ['missing password', { nom: registration.nom, email: registration.email }],
    ['invalid email', { ...registration, email: 'not-an-email' }],
    ['short password', { ...registration, motDePasse: 'short' }],
    ['six emoji password', { ...registration, motDePasse: '🔐'.repeat(6) }],
    ['overlong bcrypt password', { ...registration, motDePasse: 'é'.repeat(37) }],
    ['unexpected privilege field', { ...registration, role: 'ADMIN' }],
    ['non-object body', 'unexpected'],
  ])('rejects %s without writing to the database', async (_label, body) => {
    const response = await request(app).post('/auth/register').send(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('REQUEST_ERROR');
    expect(create).not.toHaveBeenCalled();
  });

  it('maps a Prisma unique constraint race to 409', async () => {
    create.mockRejectedValue(Object.assign(new Error('Sensitive database detail'), { code: 'P2002' }));

    const response = await request(app).post('/auth/register').send(registration);

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: 'REQUEST_ERROR', message: 'Cet e-mail est déjà utilisé.' },
    });
    expect(response.text).not.toContain('Sensitive database detail');
  });

  it('returns 409 when the email already exists', async () => {
    findUnique.mockResolvedValue({ id: 'existing-user-id' });

    const response = await request(app).post('/auth/register').send(registration);

    expect(response.status).toBe(409);
    expect(response.body.error.message).toBe('Cet e-mail est déjà utilisé.');
    expect(findUnique).toHaveBeenCalledWith({ where: { email: registration.email }, select: { id: true } });
    expect(create).not.toHaveBeenCalled();
  });

  it('returns a generic 500 and does not log submitted secrets for unexpected Prisma errors', async () => {
    create.mockRejectedValue(new Error(`Database failed for ${registration.motDePasse}`));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const response = await request(app).post('/auth/register').send(registration);

      expect(response.status).toBe(500);
      expect(response.text).not.toContain(registration.motDePasse);
      expect(response.text).not.toContain('Database failed');
      expect(log).toHaveBeenCalledOnce();
      expect(log.mock.calls[0].join(' ')).not.toContain(registration.motDePasse);
    } finally {
      log.mockRestore();
    }
  });
});
