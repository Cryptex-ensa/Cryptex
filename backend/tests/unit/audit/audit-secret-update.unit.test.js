import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../../../src/config/env.js';

// Unitaire : la base est remplacée pour isoler la décision « quoi écrire dans le journal ».
const tx = vi.hoisted(() => ({
  project: { findUnique: vi.fn() },
  membership: { findUnique: vi.fn(), findMany: vi.fn() },
  secret: { findFirst: vi.fn(), update: vi.fn() },
  auditLog: { create: vi.fn() },
  notification: { createMany: vi.fn() },
  alertSecret: { deleteMany: vi.fn() },
  alert: { deleteMany: vi.fn() },
}));
vi.mock('../../../src/services/prisma.js', () => ({
  prisma: { $transaction: (callback) => callback(tx) },
}));

import { app } from '../../../src/app.js';

const USER = '11111111-1111-4111-8111-111111111111';
const PROJECT = '22222222-2222-4222-8222-222222222222';
const SECRET = '33333333-3333-4333-8333-333333333333';
const token = jwt.sign({ id: USER }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
const put = () => request(app).put(`/projects/${PROJECT}/secrets/${SECRET}`)
  .set('Authorization', `Bearer ${token}`).send({ valeur: 'VALEUR_PRIVEE' });

describe("UNIT - Ligne d'audit d'une modification", () => {
  const secret = { id: SECRET, nom: 'API_KEY', environnement: 'PROD' };

  beforeEach(() => {
    vi.clearAllMocks();
    tx.project.findUnique.mockResolvedValue({ id: PROJECT });
    tx.secret.findFirst.mockResolvedValue(secret);
    tx.secret.update.mockResolvedValue({ ...secret, dateModification: new Date() });
    tx.membership.findMany.mockResolvedValue([]);
  });

  it.each([
    ['ADMIN', 200, 'REUSSI'],
    ['DEVELOPPEUR', 403, 'REFUSE'],
    ['LECTEUR', 403, 'REFUSE'],
  ])('%s en PROD : HTTP %i et résultat %s', async (role, status, resultat) => {
    tx.membership.findUnique.mockResolvedValue({ role });
    const response = await put();
    expect(response.status).toBe(status);
    expect(tx.auditLog.create).toHaveBeenCalledExactlyOnceWith({
      data: {
        projetId: PROJECT, auteurId: USER, type: 'MODIFICATION_SECRET',
        cible: 'API_KEY', secretId: SECRET, environnement: 'PROD', resultat,
      },
    });
    expect(JSON.stringify(tx.auditLog.create.mock.calls)).not.toContain('VALEUR_PRIVEE');
  });
});