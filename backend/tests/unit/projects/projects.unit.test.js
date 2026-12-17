
import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { env } from '../../../src/config/env.js';

const {
  transactionMock,
  projectCreateMock,
  membershipCreateMock,
  auditLogCreateMock,
  membershipFindManyMock,
} = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  projectCreateMock: vi.fn(),
  membershipCreateMock: vi.fn(),
  auditLogCreateMock: vi.fn(),
  membershipFindManyMock: vi.fn(),
}));

vi.mock('../../../src/services/prisma.js', () => ({
  prisma: {
    $transaction: transactionMock,
    membership: {
      findMany: membershipFindManyMock,
    },
  },
}));

import { app } from '../../../src/app.js';

const userId = '11111111-1111-4111-8111-111111111111';

function createToken(id = userId) {
  return jwt.sign(
    { id },
    env.JWT_SECRET,
    { algorithm: 'HS256', expiresIn: '1h' },
  );
}

const token = createToken();

describe('UNIT - Gestion des projets', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    projectCreateMock.mockResolvedValue({
      id: '22222222-2222-4222-8222-222222222222',
      nom: 'Mon projet',
    });

    membershipCreateMock.mockResolvedValue({});
    auditLogCreateMock.mockResolvedValue({});

    transactionMock.mockImplementation(async (callback) => {
      return callback({
        project: {
          create: projectCreateMock,
        },
        membership: {
          create: membershipCreateMock,
        },
        auditLog: {
          create: auditLogCreateMock,
        },
      });
    });

    membershipFindManyMock.mockResolvedValue([]);
  });

  describe('POST /projects - Création', () => {
    it('crée un projet avec un nom valide', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: 'Mon projet' });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        id: '22222222-2222-4222-8222-222222222222',
        nom: 'Mon projet',
        role: 'ADMIN',
      });

      expect(transactionMock).toHaveBeenCalledOnce();
      expect(projectCreateMock).toHaveBeenCalledOnce();
    });

    it('supprime les espaces inutiles autour du nom', async () => {
      await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: '  Mon projet  ' });

      expect(projectCreateMock).toHaveBeenCalledWith({
        data: { nom: 'Mon projet' },
        select: { id: true, nom: true },
      });
    });

    it('attribue automatiquement le rôle ADMIN au créateur', async () => {
      await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: 'Mon projet' });

      expect(membershipCreateMock).toHaveBeenCalledWith({
        data: {
          utilisateurId: userId,
          projetId: '22222222-2222-4222-8222-222222222222',
          role: 'ADMIN',
        },
      });
    });

    it('enregistre la création dans le journal d’audit', async () => {
      await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: 'Mon projet' });

      expect(auditLogCreateMock).toHaveBeenCalledWith({
        data: {
          projetId: '22222222-2222-4222-8222-222222222222',
          auteurId: userId,
          type: 'CREATION_PROJET',
          cible: 'Mon projet',
          resultat: 'REUSSI',
        },
      });
    });

    it('refuse un nom vide', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: '   ' });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse un nom trop long', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: 'A'.repeat(161) });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse les propriétés supplémentaires', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          nom: 'Mon projet',
          role: 'ADMIN',
        });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('retourne une erreur 500 si la transaction échoue', async () => {
      transactionMock.mockRejectedValue(
        new Error('Database internal error'),
      );

      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: 'Mon projet' });

      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('INTERNAL_ERROR');
      expect(response.text).not.toContain('Database internal error');
    });
  });

  describe('GET /projects - Liste des projets', () => {

it('ne retourne jamais les projets appartenant à un autre utilisateur', async () => {
  membershipFindManyMock.mockResolvedValue([
    {
      role: 'ADMIN',
      projet: {
        id: '22222222-2222-4222-8222-222222222222',
        nom: 'Mon projet privé',
      },
    },
  ]);

  const response = await request(app)
    .get('/projects')
    .set('Authorization', `Bearer ${createToken(userId)}`);

  expect(response.status).toBe(200);

  expect(response.body).toHaveLength(1);

  expect(response.body[0].nom).toBe('Mon projet privé');

  expect(membershipFindManyMock).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { utilisateurId: userId },
    })
  );

  expect(response.text).not.toContain('motDePasseHash');
});

    it('retourne les projets dont l’utilisateur est membre', async () => {
      membershipFindManyMock.mockResolvedValue([
        {
          role: 'ADMIN',
          projet: {
            id: '22222222-2222-4222-8222-222222222222',
            nom: 'Projet A',
          },
        },
        {
          role: 'LECTEUR',
          projet: {
            id: '33333333-3333-4333-8333-333333333333',
            nom: 'Projet B',
          },
        },
      ]);

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual([
        {
          id: '22222222-2222-4222-8222-222222222222',
          nom: 'Projet A',
          role: 'ADMIN',
        },
        {
          id: '33333333-3333-4333-8333-333333333333',
          nom: 'Projet B',
          role: 'LECTEUR',
        },
      ]);
    });

    it('recherche uniquement les projets du membre connecté', async () => {
      await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(membershipFindManyMock).toHaveBeenCalledWith({
        where: { utilisateurId: userId },
        select: {
          role: true,
          projet: {
            select: {
              id: true,
              nom: true,
            },
          },
        },
      });
    });

    it('retourne une liste vide si l’utilisateur ne possède aucun projet', async () => {
      membershipFindManyMock.mockResolvedValue([]);

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual([]);
    });

    it('ne retourne pas les informations confidentielles des projets', async () => {
      membershipFindManyMock.mockResolvedValue([
        {
          role: 'ADMIN',
          projet: {
            id: '22222222-2222-4222-8222-222222222222',
            nom: 'Projet A',
          },
        },
      ]);

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.body[0]).not.toHaveProperty('secrets');
      expect(response.body[0]).not.toHaveProperty('membres');
    });

    it('retourne une erreur 500 si la consultation échoue', async () => {
      membershipFindManyMock.mockRejectedValue(
        new Error('Database internal error'),
      );

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('INTERNAL_ERROR');
      expect(response.text).not.toContain('Database internal error');
    });
  });
});
