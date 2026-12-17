
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

import { env } from '../../../src/config/env.js';

const {
  transactionMock,
  projectFindUniqueMock,
  membershipFindUniqueMock,
  secretFindUniqueMock,
  secretCreateMock,
  auditLogCreateMock,
} = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  membershipFindUniqueMock: vi.fn(),
  secretFindUniqueMock: vi.fn(),
  secretCreateMock: vi.fn(),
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

const token = jwt.sign(
  { id: USER_ID },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
);

const validSecret = {
  nom: 'DATABASE_PASSWORD',
  valeur: 'MySuperSecretPassword123!',
  env: 'DEV',
};

describe('UNIT - Ajouter un secret', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    projectFindUniqueMock.mockResolvedValue({
      id: PROJECT_ID,
    });

    membershipFindUniqueMock.mockResolvedValue({
      role: 'ADMIN',
    });

    secretFindUniqueMock.mockResolvedValue(null);

    secretCreateMock.mockImplementation(async ({ data }) => ({
      id: SECRET_ID,
      nom: data.nom,
      environnement: data.environnement,
      ...data,
    }));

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
          findUnique: secretFindUniqueMock,
          create: secretCreateMock,
        },
        auditLog: {
          create: auditLogCreateMock,
        },
      });
    });
  });

  it('ajoute un secret avec des données valides', async () => {
    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send(validSecret);

    expect(response.status).toBe(201);

    expect(response.body).toEqual({
      id: SECRET_ID,
      nom: 'DATABASE_PASSWORD',
      env: 'DEV',
    });

    expect(secretCreateMock).toHaveBeenCalledOnce();
  });

  it('refuse un nom vide', async () => {
    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...validSecret,
        nom: '   ',
      });

    expect(response.status).toBe(400);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it('refuse une valeur vide', async () => {
    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...validSecret,
        valeur: '',
      });

    expect(response.status).toBe(400);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it('refuse un environnement invalide', async () => {
    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...validSecret,
        env: 'STAGING',
      });

    expect(response.status).toBe(400);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it('refuse un nom supérieur à 160 caractères', async () => {
    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...validSecret,
        nom: 'A'.repeat(161),
      });

    expect(response.status).toBe(400);
  });

  it('refuse les propriétés supplémentaires', async () => {
    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...validSecret,
        role: 'ADMIN',
        utilisateurId: USER_ID,
      });

    expect(response.status).toBe(400);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it('refuse un secret déjà existant dans le même environnement', async () => {
    secretFindUniqueMock.mockResolvedValue({
      id: SECRET_ID,
    });

    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send(validSecret);

    expect(response.status).toBe(409);
    expect(secretCreateMock).not.toHaveBeenCalled();
  });

  it('autorise un Développeur à ajouter un secret en DEV', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'DEVELOPPEUR',
    });

    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send(validSecret);

    expect(response.status).toBe(201);
  });

  it('autorise un Développeur à ajouter un secret en TEST', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'DEVELOPPEUR',
    });

    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...validSecret,
        env: 'TEST',
      });

    expect(response.status).toBe(201);
  });

  it('interdit au Développeur d ajouter un secret en PROD', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'DEVELOPPEUR',
    });

    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...validSecret,
        env: 'PROD',
      });

    expect(response.status).toBe(403);
    expect(secretCreateMock).not.toHaveBeenCalled();
  });

  it('interdit au Lecteur d ajouter un secret', async () => {
    membershipFindUniqueMock.mockResolvedValue({
      role: 'LECTEUR',
    });

    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send(validSecret);

    expect(response.status).toBe(403);
    expect(secretCreateMock).not.toHaveBeenCalled();
  });

  it('refuse un utilisateur qui ne possède pas le projet', async () => {
    membershipFindUniqueMock.mockResolvedValue(null);

    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send(validSecret);

    expect(response.status).toBe(403);
    expect(secretCreateMock).not.toHaveBeenCalled();
  });

  it('enregistre la création dans le journal d audit', async () => {
    await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send(validSecret);

    expect(auditLogCreateMock).toHaveBeenCalledWith({
      data: expect.objectContaining({
        projetId: PROJECT_ID,
        auteurId: USER_ID,
        type: 'AJOUT_SECRET',
        cible: 'DATABASE_PASSWORD',
        environnement: 'DEV',
        resultat: 'REUSSI',
      }),
    });
  });


it('ne divulgue pas la valeur du secret en cas d erreur serveur', async () => {
  transactionMock.mockRejectedValue(
    new Error(validSecret.valeur)
  );

  const response = await request(app)
    .post(`/projects/${PROJECT_ID}/secrets`)
    .set('Authorization', `Bearer ${token}`)
    .send(validSecret);

  expect(response.status).toBe(500);

  expect(response.text).not.toContain(validSecret.valeur);
});


  it('ne retourne jamais la valeur du secret dans la réponse', async () => {
    const response = await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send(validSecret);

    expect(response.status).toBe(201);

    expect(response.text).not.toContain(validSecret.valeur);
    expect(response.body).not.toHaveProperty('valeur');
    expect(response.body).not.toHaveProperty('valeurChiffree');
  });

  it('ne met jamais la valeur du secret dans le journal', async () => {
    await request(app)
      .post(`/projects/${PROJECT_ID}/secrets`)
      .set('Authorization', `Bearer ${token}`)
      .send(validSecret);

    const auditData = auditLogCreateMock.mock.calls[0][0].data;

    expect(JSON.stringify(auditData))
      .not.toContain(validSecret.valeur);
  });
});
