import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';

const { $transaction, projectCreate, membershipCreate, auditCreate } = vi.hoisted(() => ({
  $transaction: vi.fn(),
  projectCreate: vi.fn(),
  membershipCreate: vi.fn(),
  auditCreate: vi.fn(),
}));

vi.mock('../src/services/prisma.js', () => ({
  prisma: {
    $transaction,
    user: { create: vi.fn(), findUnique: vi.fn() },
  },
}));

import { app } from '../src/app.js';

const userId = '4d538daa-bdd7-4e8c-8b8b-a4564c8d1111';
const token = jwt.sign({ id: userId }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
const project = { id: '7cc8da48-7954-44e3-9984-f82c760f1c11', nom: 'Cryptex' };

describe('POST /projects', () => {
  beforeEach(() => {
    projectCreate.mockReset().mockResolvedValue(project);
    membershipCreate.mockReset().mockResolvedValue({});
    auditCreate.mockReset().mockResolvedValue({});
    $transaction.mockReset().mockImplementation(async (callback) => callback({
      project: { create: projectCreate },
      membership: { create: membershipCreate },
      auditLog: { create: auditCreate },
    }));
  });

  it('creates the project, assigns its creator Admin, and writes the audit event atomically', async () => {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send({ nom: ' Cryptex ' });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ ...project, role: 'ADMIN' });
    expect($transaction).toHaveBeenCalledOnce();
    expect(projectCreate).toHaveBeenCalledWith({
      data: { nom: 'Cryptex' },
      select: { id: true, nom: true },
    });
    expect(membershipCreate).toHaveBeenCalledWith({
      data: { utilisateurId: userId, projetId: project.id, role: 'ADMIN' },
    });
    expect(auditCreate).toHaveBeenCalledWith({
      data: {
        projetId: project.id,
        auteurId: userId,
        type: 'CREATION_PROJET',
        cible: 'Cryptex',
        resultat: 'REUSSI',
      },
    });
  });

  it.each([
    ['missing name', {}],
    ['empty name', { nom: '   ' }],
    ['name over database limit', { nom: 'x'.repeat(161) }],
    ['unexpected role override', { nom: 'Cryptex', role: 'LECTEUR' }],
  ])('rejects %s without writing to the database', async (_label, body) => {
    const response = await request(app)
      .post('/projects')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

    expect(response.status).toBe(400);
    expect($transaction).not.toHaveBeenCalled();
  });

  it.each([
    ['missing bearer token', undefined],
    ['malformed bearer token', 'Bearer invalid-token'],
    ['wrong signing secret', `Bearer ${jwt.sign({ id: userId }, 'wrong-secret', { algorithm: 'HS256' })}`],
    ['expired token', `Bearer ${jwt.sign({ id: userId }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: -1 })}`],
  ])('rejects %s with 401', async (_label, authorization) => {
    const req = request(app).post('/projects').send({ nom: 'Cryptex' });
    if (authorization) req.set('Authorization', authorization);

    const response = await req;

    expect(response.status).toBe(401);
    expect($transaction).not.toHaveBeenCalled();
  });

  it('returns a generic 500 when project creation fails', async () => {
    $transaction.mockRejectedValue(new Error('Sensitive database details'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: 'Cryptex' });

      expect(response.status).toBe(500);
      expect(response.text).not.toContain('Sensitive database details');
      expect(projectCreate).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });
});
