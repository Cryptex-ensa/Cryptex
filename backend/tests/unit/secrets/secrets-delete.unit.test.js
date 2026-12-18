
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

import { env } from '../../../src/config/env.js';

const {
  transactionMock,
  projectFindUniqueMock,
  membershipFindUniqueMock,
  secretFindFirstMock,
  secretDeleteMock,
  auditLogCreateMock,
  alertSecretDeleteManyMock,
  alertDeleteManyMock,
} = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  membershipFindUniqueMock: vi.fn(),
  secretFindFirstMock: vi.fn(),
  secretDeleteMock: vi.fn(),
  auditLogCreateMock: vi.fn(),
  alertSecretDeleteManyMock: vi.fn(),
  alertDeleteManyMock: vi.fn(),
}));

vi.mock('../../../src/services/prisma.js', () => ({
  prisma: {
    $transaction: transactionMock,
  },
}));

import { app } from '../../../src/app.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const PROJECT_ID = '22222222-2222-4222-8222-222222222222';
const SECRET_ID = '33333333-3333-4333-8333-333333333333';

const token = jwt.sign(
  { id: USER_ID },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
);

describe('UNIT - Supprimer un secret', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    projectFindUniqueMock.mockResolvedValue({
      id: PROJECT_ID,
    });

    membershipFindUniqueMock.mockResolvedValue({
      role: 'ADMIN',
    });

    secretFindFirstMock.mockResolvedValue({
      id: SECRET_ID,
      nom: 'DATABASE_PASSWORD',
      environnement: 'DEV',
    });

    secretDeleteMock.mockResolvedValue({
      id: SECRET_ID,
    });

    auditLogCreateMock.mockResolvedValue({});
    alertSecretDeleteManyMock.mockResolvedValue({ count: 1 });
    alertDeleteManyMock.mockResolvedValue({ count: 0 });

    transactionMock.mockImplementation(async (callback) => {
      return callback({
        project: {
          findUnique: projectFindUniqueMock,
        },
        membership: {
          findUnique: membershipFindUniqueMock,
        },
        secret: {
          findFirst: secretFindFirstMock,
          delete: secretDeleteMock,
        },
        auditLog: {
          create: auditLogCreateMock,
        },
        alertSecret: {
          deleteMany: alertSecretDeleteManyMock,
        },
        alert: {
          deleteMany: alertDeleteManyMock,
        },
      });
    });
  });

  it('supprime correctement un secret pour un Admin', async () => {
    const response = await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(204);
    expect(secretDeleteMock).toHaveBeenCalledWith({
      where: { id: SECRET_ID },
    });
  });

  it('autorise un Développeur à supprimer un secret DEV', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'DEVELOPPEUR',
    });

    const response = await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(204);
  });

  it('interdit au Développeur de supprimer un secret PROD', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'DEVELOPPEUR',
    });

    secretFindFirstMock.mockResolvedValue({
      id: SECRET_ID,
      nom: 'DATABASE_PASSWORD',
      environnement: 'PROD',
    });

    const response = await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(secretDeleteMock).not.toHaveBeenCalled();
  });

  it('interdit au Lecteur de supprimer un secret', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'LECTEUR',
    });

    const response = await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(secretDeleteMock).not.toHaveBeenCalled();
  });

  it('refuse la suppression par un non-membre', async () => {
    membershipFindUniqueMock.mockResolvedValue(null);

    const response = await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(secretDeleteMock).not.toHaveBeenCalled();
  });

  it('refuse un secret inexistant', async () => {
    secretFindFirstMock.mockResolvedValue(null);

    const response = await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(404);
  });

  it('refuse un identifiant de projet invalide', async () => {
    const response = await request(app)
      .delete(`/projects/invalid-id/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(400);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it('refuse un identifiant de secret invalide', async () => {
    const response = await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/invalid-id`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(400);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it('supprime les associations entre les alertes et le secret', async () => {
    await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(alertSecretDeleteManyMock).toHaveBeenCalledWith({
      where: { secretId: SECRET_ID },
    });
  });

  it('supprime les alertes qui ne contiennent plus aucun secret', async () => {
    await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(alertDeleteManyMock).toHaveBeenCalledWith({
      where: {
        projetId: PROJECT_ID,
        secrets: { none: {} },
      },
    });
  });

  it('enregistre la suppression dans le journal avant de supprimer le secret', async () => {
    await request(app)
      .delete(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`);

    expect(auditLogCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        projetId: PROJECT_ID,
        auteurId: USER_ID,
        type: 'SUPPRESSION_SECRET',
        cible: 'DATABASE_PASSWORD',
        secretId: SECRET_ID,
        environnement: 'DEV',
        resultat: 'REUSSI',
      }),
    });

    expect(auditLogCreateMock.mock.invocationCallOrder[0])
      .toBeLessThan(secretDeleteMock.mock.invocationCallOrder[0]);
  });
});
