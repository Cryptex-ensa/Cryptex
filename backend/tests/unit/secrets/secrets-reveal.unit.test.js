
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

import { env } from '../../../src/config/env.js';
import { encryptSecret } from '../../../src/services/encryption.js';

const {
  transactionMock,
  projectFindUniqueMock,
  membershipFindUniqueMock,
  secretFindFirstMock,
  auditLogCreateMock,
} = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  membershipFindUniqueMock: vi.fn(),
  secretFindFirstMock: vi.fn(),
  auditLogCreateMock: vi.fn(),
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

const SECRET_VALUE = 'MySuperSecretPassword123!';

const token = jwt.sign(
  { id: USER_ID },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
);

const encryptedSecret = encryptSecret(SECRET_VALUE);

describe('UNIT - Révéler un secret', () => {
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
      ...encryptedSecret,
    });

    auditLogCreateMock.mockResolvedValue({});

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
        },
        auditLog: {
          create: auditLogCreateMock,
        },
      });
    });
  });

  it('révèle correctement un secret pour un Admin', async () => {
    const response = await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);

    expect(response.body).toEqual({
      id: SECRET_ID,
      nom: 'DATABASE_PASSWORD',
      env: 'DEV',
      valeur: SECRET_VALUE,
    });
  });

  it('révèle un secret pour un Développeur', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'DEVELOPPEUR',
    });

    const response = await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.valeur).toBe(SECRET_VALUE);
  });

  it('interdit au Lecteur de révéler un secret', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'LECTEUR',
    });

    const response = await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);

    expect(auditLogCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'REVELATION_SECRET',
        resultat: 'REFUSE',
      }),
    });
  });

  it('refuse la révélation par un utilisateur non membre', async () => {
    membershipFindUniqueMock.mockResolvedValue(null);

    const response = await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(403);
    expect(auditLogCreateMock).toHaveBeenCalledOnce();
  });

  it('refuse un secret inexistant', async () => {
    secretFindFirstMock.mockResolvedValue(null);

    const response = await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(404);
  });

  it('refuse un projet inexistant', async () => {
    projectFindUniqueMock.mockResolvedValue(null);

    const response = await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(404);
  });

  it('refuse un identifiant de secret invalide', async () => {
    const response = await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/invalid-id/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(400);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it('refuse de révéler une valeur chiffrée dont le tag est modifié', async () => {
    secretFindFirstMock.mockResolvedValue({
      id: SECRET_ID,
      nom: 'DATABASE_PASSWORD',
      environnement: 'DEV',
      ...encryptedSecret,
      tag: Buffer.alloc(16, 0).toString('base64'),
    });

    const response = await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(500);
    expect(response.text).not.toContain(SECRET_VALUE);

    expect(auditLogCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'REVELATION_SECRET',
        resultat: 'REFUSE',
        detail: 'Échec du contrôle d’intégrité.',
      }),
    });
  });

  it('enregistre une révélation réussie dans le journal', async () => {
    await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(auditLogCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        projetId: PROJECT_ID,
        auteurId: USER_ID,
        type: 'REVELATION_SECRET',
        cible: 'DATABASE_PASSWORD',
        secretId: SECRET_ID,
        environnement: 'DEV',
        resultat: 'REUSSI',
      }),
    });
  });

  it('ne divulgue pas les données chiffrées dans la réponse', async () => {
    const response = await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    expect(response.status).toBe(200);

    expect(response.body).not.toHaveProperty('valeurChiffree');
    expect(response.body).not.toHaveProperty('iv');
    expect(response.body).not.toHaveProperty('tag');
  });

  it('ne place jamais la valeur du secret dans le journal', async () => {
    await request(app)
      .get(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}/reveal`)
      .set('Authorization', `Bearer ${token}`);

    const auditData = auditLogCreateMock.mock.calls[0][0].data;

    expect(JSON.stringify(auditData)).not.toContain(SECRET_VALUE);
  });
});
