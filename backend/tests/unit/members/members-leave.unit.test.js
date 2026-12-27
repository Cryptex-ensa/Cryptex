import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

import { env } from '../../../src/config/env.js';

const {
  transactionMock,
  queryRawMock,
  projectFindUniqueMock,
  membershipFindUniqueMock,
  membershipCountMock,
  membershipDeleteMock,
  auditLogCreateMock,
  auditLogFindManyMock,
  alertCreateMock,
} = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  queryRawMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  membershipFindUniqueMock: vi.fn(),
  membershipCountMock: vi.fn(),
  membershipDeleteMock: vi.fn(),
  auditLogCreateMock: vi.fn(),
  auditLogFindManyMock: vi.fn(),
  alertCreateMock: vi.fn(),
}));

vi.mock('../../../src/services/prisma.js', () => ({
  prisma: {
    $transaction: transactionMock,
  },
}));

import { app } from '../../../src/app.js';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const PROJECT_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_ID = '33333333-3333-4333-8333-333333333333';
const SECRET_A = '44444444-4444-4444-8444-444444444444';
const SECRET_B = '55555555-5555-4555-8555-555555555555';

const token = jwt.sign(
  { id: USER_ID },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
);

const url = `/projects/${PROJECT_ID}/leave`;

describe('UNIT - Quitter un projet', () => {
  // Rôle de la personne connectée dans le projet (null = non membre).
  let myRole;
  let adminCount;

  const leave = (path = url, bearer = token) => request(app)
    .post(path)
    .set('Authorization', `Bearer ${bearer}`);

  beforeEach(() => {
    vi.clearAllMocks();

    myRole = 'DEVELOPPEUR';
    adminCount = 2;

    queryRawMock.mockResolvedValue([]);
    projectFindUniqueMock.mockResolvedValue({ id: PROJECT_ID });
    membershipFindUniqueMock.mockImplementation(async () => (
      myRole ? { role: myRole, utilisateur: { email: 'salma@example.com' } } : null
    ));
    membershipCountMock.mockImplementation(async () => adminCount);
    membershipDeleteMock.mockResolvedValue({});
    auditLogCreateMock.mockResolvedValue({});
    auditLogFindManyMock.mockResolvedValue([]);
    alertCreateMock.mockResolvedValue({});

    transactionMock.mockImplementation(async (callback) => callback({
      $queryRaw: queryRawMock,
      project: { findUnique: projectFindUniqueMock },
      membership: {
        findUnique: membershipFindUniqueMock,
        count: membershipCountMock,
        delete: membershipDeleteMock,
        findMany: vi.fn().mockResolvedValue([]),
      },
      auditLog: { create: auditLogCreateMock, findMany: auditLogFindManyMock },
      alert: { create: alertCreateMock },
    }));
  });

  describe('départ d’un membre normal', () => {
    it.each(['DEVELOPPEUR', 'LECTEUR'])('un %s quitte le projet (204, sans corps)', async (role) => {
      myRole = role;

      const response = await leave();

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect(membershipDeleteMock).toHaveBeenCalledOnce();
      expect(membershipDeleteMock.mock.calls[0][0]).toEqual({
        where: { utilisateurId_projetId: { utilisateurId: USER_ID, projetId: PROJECT_ID } },
      });
    });

    it("un Admin peut quitter le projet s'il y a un autre Admin", async () => {
      myRole = 'ADMIN';
      adminCount = 2;

      const response = await leave();

      expect(response.status).toBe(204);
      expect(membershipDeleteMock).toHaveBeenCalledOnce();
    });

    it("enregistre le départ dans le journal d'audit (US-10c, critère 5)", async () => {
      await leave();

      expect(auditLogCreateMock).toHaveBeenCalledOnce();
      expect(auditLogCreateMock.mock.calls[0][0].data).toMatchObject({
        projetId: PROJECT_ID,
        auteurId: USER_ID,
        type: 'DEPART_VOLONTAIRE',
        cible: 'salma@example.com',
        detail: 'Rôle : DEVELOPPEUR',
        resultat: 'REUSSI',
      });
    });

    it("ne retire que l'appelant : un identifiant envoyé dans le corps est ignoré", async () => {
      const response = await request(app)
        .post(url)
        .set('Authorization', `Bearer ${token}`)
        .send({ userId: OTHER_ID, utilisateurId: OTHER_ID });

      expect(response.status).toBe(204);
      expect(membershipDeleteMock.mock.calls[0][0].where.utilisateurId_projetId.utilisateurId).toBe(USER_ID);
    });
  });

  describe('alerte des secrets à changer (CRY-28, US-10c critère 6)', () => {
    it('cherche les secrets révélés avec succès par la personne qui part, dans ce projet', async () => {
      await leave();

      expect(auditLogFindManyMock.mock.calls[0][0]).toEqual({
        where: {
          projetId: PROJECT_ID,
          auteurId: USER_ID,
          type: 'REVELATION_SECRET',
          resultat: 'REUSSI',
          secretId: { not: null },
        },
        select: { secretId: true },
        distinct: ['secretId'],
      });
    });

    it("crée une alerte liée aux secrets révélés", async () => {
      auditLogFindManyMock.mockResolvedValue([{ secretId: SECRET_A }, { secretId: SECRET_B }]);

      await leave();

      expect(alertCreateMock).toHaveBeenCalledOnce();
      expect(alertCreateMock.mock.calls[0][0]).toEqual({
        data: {
          projetId: PROJECT_ID,
          utilisateurId: USER_ID,
          secrets: { create: [{ secretId: SECRET_A }, { secretId: SECRET_B }] },
        },
      });
    });

    it("ne crée aucune alerte si la personne n'avait rien révélé", async () => {
      auditLogFindManyMock.mockResolvedValue([]);

      const response = await leave();

      expect(response.status).toBe(204);
      expect(alertCreateMock).not.toHaveBeenCalled();
    });

    it("déclenche l'alerte après le départ effectif", async () => {
      auditLogFindManyMock.mockResolvedValue([{ secretId: SECRET_A }]);

      await leave();

      expect(membershipDeleteMock.mock.invocationCallOrder[0])
        .toBeLessThan(alertCreateMock.mock.invocationCallOrder[0]);
    });

    it("renvoie 500 si la création de l'alerte échoue (la transaction annule le départ)", async () => {
      auditLogFindManyMock.mockResolvedValue([{ secretId: SECRET_A }]);
      alertCreateMock.mockRejectedValue(new Error('échec alerte'));

      const response = await leave();

      expect(response.status).toBe(500);
    });
  });

  describe('dernier Admin protégé (RG-10, RG-15, US-10c critère 4)', () => {
    it('refuse le départ du seul Admin (409) avec le message attendu', async () => {
      myRole = 'ADMIN';
      adminCount = 1;

      const response = await leave();

      expect(response.status).toBe(409);
      expect(response.body.error.message).toBe('Nommez un autre Admin avant de quitter le projet.');
    });

    it("ne supprime rien, ne journalise rien et ne crée aucune alerte quand il est refusé", async () => {
      myRole = 'ADMIN';
      adminCount = 1;

      await leave();

      expect(membershipDeleteMock).not.toHaveBeenCalled();
      expect(auditLogCreateMock).not.toHaveBeenCalled();
      expect(auditLogFindManyMock).not.toHaveBeenCalled();
      expect(alertCreateMock).not.toHaveBeenCalled();
    });

    it('compte les Admins du bon projet', async () => {
      myRole = 'ADMIN';

      await leave();

      expect(membershipCountMock.mock.calls[0][0]).toEqual({
        where: { projetId: PROJECT_ID, role: 'ADMIN' },
      });
    });

    it.each(['DEVELOPPEUR', 'LECTEUR'])('un %s n’est jamais bloqué, même s’il n’y a qu’un Admin', async (role) => {
      myRole = role;
      adminCount = 1;

      const response = await leave();

      expect(response.status).toBe(204);
      expect(membershipCountMock).not.toHaveBeenCalled();
    });

    it('verrouille le projet avant de lire le rôle et de supprimer', async () => {
      myRole = 'ADMIN';

      await leave();

      expect(queryRawMock).toHaveBeenCalledOnce();
      expect(queryRawMock.mock.invocationCallOrder[0])
        .toBeLessThan(membershipFindUniqueMock.mock.invocationCallOrder[0]);
      expect(queryRawMock.mock.invocationCallOrder[0])
        .toBeLessThan(membershipDeleteMock.mock.invocationCallOrder[0]);
    });
  });

  describe('accès refusé', () => {
    it("refuse (403) quelqu'un qui n'est pas membre du projet", async () => {
      myRole = null;

      const response = await leave();

      expect(response.status).toBe(403);
      expect(membershipDeleteMock).not.toHaveBeenCalled();
      expect(alertCreateMock).not.toHaveBeenCalled();
    });

    it('journalise la tentative refusée', async () => {
      myRole = null;

      await leave();

      expect(auditLogCreateMock).toHaveBeenCalledOnce();
      expect(auditLogCreateMock.mock.calls[0][0].data).toMatchObject({
        type: 'DEPART_VOLONTAIRE',
        auteurId: USER_ID,
        resultat: 'REFUSE',
      });
    });

    it('refuse (403) quand le projet n’existe pas, sans révéler son absence', async () => {
      projectFindUniqueMock.mockResolvedValue(null);

      const response = await leave();

      expect(response.status).toBe(403);
      expect(membershipDeleteMock).not.toHaveBeenCalled();
    });
  });

  describe('paramètres et authentification', () => {
    it("refuse un identifiant de projet qui n'est pas un UUID", async () => {
      const response = await leave('/projects/pas-un-uuid/leave');

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse une requête sans jeton', async () => {
      const response = await request(app).post(url);

      expect(response.status).toBe(401);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse un jeton invalide', async () => {
      const response = await leave(url, 'jeton.invalide.ici');

      expect(response.status).toBe(401);
    });
  });

  describe('erreur interne', () => {
    it('renvoie 500 sans détail si la base échoue', async () => {
      transactionMock.mockRejectedValue(new Error('connexion perdue : secret-interne'));

      const response = await leave();

      expect(response.status).toBe(500);
      expect(JSON.stringify(response.body)).not.toContain('secret-interne');
    });
  });
});