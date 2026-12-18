
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

import { env } from '../../../src/config/env.js';

const {
  transactionMock,
  projectFindUniqueMock,
  membershipFindUniqueMock,
  secretFindFirstMock,
  secretUpdateMock,
  auditLogCreateMock,
  membershipFindManyMock,
  notificationCreateManyMock,
  alertSecretDeleteManyMock,
  alertDeleteManyMock,
} = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  membershipFindUniqueMock: vi.fn(),
  secretFindFirstMock: vi.fn(),
  secretUpdateMock: vi.fn(),
  auditLogCreateMock: vi.fn(),
  membershipFindManyMock: vi.fn(),
  notificationCreateManyMock: vi.fn(),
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

const OLD_VALUE = 'OldSecret123!';
const NEW_VALUE = 'NewSecret456!';

const token = jwt.sign(
  { id: USER_ID },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
);

describe('UNIT - Modifier un secret', () => {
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

    secretUpdateMock.mockImplementation(async ({ data }) => ({
      id: SECRET_ID,
      nom: 'DATABASE_PASSWORD',
      environnement: 'DEV',
      dateModification: data.dateModification,
      ...data,
    }));

    auditLogCreateMock.mockResolvedValue({});

    membershipFindManyMock.mockResolvedValue([
      { utilisateurId: USER_ID },
    ]);

    notificationCreateManyMock.mockResolvedValue({ count: 1 });
    alertSecretDeleteManyMock.mockResolvedValue({ count: 0 });
    alertDeleteManyMock.mockResolvedValue({ count: 0 });

    transactionMock.mockImplementation(async (callback) => {
      return callback({
        project: {
          findUnique: projectFindUniqueMock,
        },
        membership: {
          findUnique: membershipFindUniqueMock,
          findMany: membershipFindManyMock,
        },
        secret: {
          findFirst: secretFindFirstMock,
          update: secretUpdateMock,
        },
        auditLog: {
          create: auditLogCreateMock,
        },
        notification: {
          createMany: notificationCreateManyMock,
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

  it('modifie un secret avec une nouvelle valeur', async () => {
    const response = await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(response.status).toBe(200);

    expect(response.body).toEqual({
      id: SECRET_ID,
      nom: 'DATABASE_PASSWORD',
      env: 'DEV',
      modifieLe: expect.any(String),
    });

    expect(secretUpdateMock).toHaveBeenCalledOnce();
  });

  it('chiffre la nouvelle valeur avant son enregistrement', async () => {
    await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    const updateData = secretUpdateMock.mock.calls[0][0].data;

    expect(updateData.valeurChiffree).toBeDefined();
    expect(updateData.iv).toBeDefined();
    expect(updateData.tag).toBeDefined();

    expect(updateData.valeurChiffree).not.toBe(NEW_VALUE);
    expect(JSON.stringify(updateData)).not.toContain(NEW_VALUE);
  });

  it('met à jour la date de modification', async () => {
    await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    const updateData = secretUpdateMock.mock.calls[0][0].data;

    expect(updateData.dateModification).toBeInstanceOf(Date);
  });

  it('refuse une valeur vide', async () => {
    const response = await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: '' });

    expect(response.status).toBe(400);
    expect(secretUpdateMock).not.toHaveBeenCalled();
  });

  it('refuse les propriétés supplémentaires', async () => {
    const response = await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        valeur: NEW_VALUE,
        nom: 'NEW_NAME',
        environnement: 'PROD',
      });

    expect(response.status).toBe(400);
    expect(secretUpdateMock).not.toHaveBeenCalled();
  });

  it('autorise un Développeur à modifier un secret DEV', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'DEVELOPPEUR',
    });

    const response = await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(response.status).toBe(200);
  });

  it('interdit au Développeur de modifier un secret PROD', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'DEVELOPPEUR',
    });

    secretFindFirstMock.mockResolvedValue({
      id: SECRET_ID,
      nom: 'DATABASE_PASSWORD',
      environnement: 'PROD',
    });

    const response = await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(response.status).toBe(403);
    expect(secretUpdateMock).not.toHaveBeenCalled();
  });

  it('interdit au Lecteur de modifier un secret', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'LECTEUR',
    });

    const response = await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(response.status).toBe(403);
    expect(secretUpdateMock).not.toHaveBeenCalled();
  });

  it('refuse la modification par un non-membre', async () => {
    membershipFindUniqueMock.mockResolvedValue(null);

    const response = await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(response.status).toBe(403);
    expect(secretUpdateMock).not.toHaveBeenCalled();
  });

  it('refuse un secret inexistant', async () => {
    secretFindFirstMock.mockResolvedValue(null);

    const response = await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(response.status).toBe(404);
  });

  it('enregistre la modification dans le journal sans révéler la valeur', async () => {
    await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    const auditData = auditLogCreateMock.mock.calls[0][0].data;

    expect(auditData).toEqual(
      expect.objectContaining({
        projetId: PROJECT_ID,
        auteurId: USER_ID,
        type: 'MODIFICATION_SECRET',
        cible: 'DATABASE_PASSWORD',
        resultat: 'REUSSI',
      })
    );

    expect(JSON.stringify(auditData)).not.toContain(NEW_VALUE);
    expect(JSON.stringify(auditData)).not.toContain(OLD_VALUE);
  });

  it('notifie les membres du projet sans divulguer la valeur', async () => {
    await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(notificationCreateManyMock).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          utilisateurId: USER_ID,
          type: 'SECRET_MODIFIE',
        }),
      ],
    });

    const notifications = notificationCreateManyMock.mock.calls[0][0];

    expect(JSON.stringify(notifications)).not.toContain(NEW_VALUE);
  });

  it('supprime les associations d alertes après modification', async () => {
    await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(alertSecretDeleteManyMock).toHaveBeenCalledWith({
      where: { secretId: SECRET_ID },
    });

    expect(alertDeleteManyMock).toHaveBeenCalledOnce();
  });

  it('ne divulgue pas la nouvelle valeur dans la réponse', async () => {
    const response = await request(app)
      .put(`/projects/${PROJECT_ID}/secrets/${SECRET_ID}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ valeur: NEW_VALUE });

    expect(response.status).toBe(200);
    expect(response.text).not.toContain(NEW_VALUE);
    expect(response.body).not.toHaveProperty('valeur');
    expect(response.body).not.toHaveProperty('valeurChiffree');
  });
});
