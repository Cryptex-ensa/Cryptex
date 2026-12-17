
import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi,
} from 'vitest';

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
const projectId = '22222222-2222-4222-8222-222222222222';

const token = jwt.sign(
  { id: userId },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' },
);

const validProject = { nom: 'Mon projet' };

describe('FUNCTIONAL - Gestion des projets', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    projectCreateMock.mockResolvedValue({
      id: projectId,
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

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('POST /projects', () => {
    it('retourne HTTP 201 pour une création réussie', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send(validProject);

      expect(response.status).toBe(201);
      expect(response.headers['content-type'])
        .toContain('application/json');

      expect(response.body).toEqual({
        id: projectId,
        nom: 'Mon projet',
        role: 'ADMIN',
      });
    });

    it('retourne HTTP 401 sans jeton', async () => {
      const response = await request(app)
        .post('/projects')
        .send(validProject);

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('REQUEST_ERROR');
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('retourne HTTP 401 avec un jeton invalide', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', 'Bearer faux-jeton')
        .send(validProject);

      expect(response.status).toBe(401);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('retourne HTTP 400 si le nom est absent', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.error.code).toBe('REQUEST_ERROR');
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('retourne HTTP 400 si le nom est vide', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: '   ' });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('retourne HTTP 400 si le nom dépasse 160 caractères', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({ nom: 'A'.repeat(161) });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse les propriétés non autorisées', async () => {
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

    it('retourne HTTP 400 pour un JSON mal formé', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .set('Content-Type', 'application/json')
        .send('{json invalide');

      expect(response.status).toBe(400);
    });

    it('retourne HTTP 413 si le corps dépasse 16 KB', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          nom: 'A'.repeat(20000),
        });

      expect(response.status).toBe(413);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('retourne HTTP 500 sans révéler les détails internes', async () => {
      transactionMock.mockRejectedValue(
        new Error('Internal database connection information'),
      );

      const errorSpy = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});

      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send(validProject);

      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('INTERNAL_ERROR');
      expect(response.text).not.toContain('Internal database');
      expect(errorSpy).toHaveBeenCalled();
    });
  });

  describe('GET /projects', () => {
    it('retourne HTTP 200 avec les projets de l’utilisateur', async () => {
      membershipFindManyMock.mockResolvedValue([
        {
          role: 'ADMIN',
          projet: {
            id: projectId,
            nom: 'Mon projet',
          },
        },
      ]);

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.headers['content-type'])
        .toContain('application/json');

      expect(response.body).toEqual([
        {
          id: projectId,
          nom: 'Mon projet',
          role: 'ADMIN',
        },
      ]);
    });

    it('retourne HTTP 200 avec un tableau vide si aucun projet', async () => {
      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual([]);
    });

    it('retourne HTTP 401 sans authentification', async () => {
      const response = await request(app)
        .get('/projects');

      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('REQUEST_ERROR');
      expect(membershipFindManyMock).not.toHaveBeenCalled();
    });

    it('retourne HTTP 401 avec un jeton invalide', async () => {
      const response = await request(app)
        .get('/projects')
        .set('Authorization', 'Bearer faux-jeton');

      expect(response.status).toBe(401);
      expect(membershipFindManyMock).not.toHaveBeenCalled();
    });

    it('retourne HTTP 500 si la consultation échoue', async () => {
      membershipFindManyMock.mockRejectedValue(
        new Error('Internal database connection information'),
      );

      vi.spyOn(console, 'error')
        .mockImplementation(() => {});

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(500);
      expect(response.body.error.code).toBe('INTERNAL_ERROR');
      expect(response.text).not.toContain('Internal database');
    });
  });
});
