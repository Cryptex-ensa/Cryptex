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
const TARGET_ID = '33333333-3333-4333-8333-333333333333';
const SECRET_A = '44444444-4444-4444-8444-444444444444';
const SECRET_B = '55555555-5555-4555-8555-555555555555';

const token = jwt.sign(
  { id: USER_ID },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
);

const url = (userId = TARGET_ID) => `/projects/${PROJECT_ID}/members/${userId}`;

describe('UNIT - Retirer un membre', () => {
  // Rôle de la personne connectée (null = non membre) et rôle de la cible (null = non membre).
  let callerRole;
  let targetRole;
  let adminCount;

  const del = (path = url(), bearer = token) => request(app)
    .delete(path)
    .set('Authorization', `Bearer ${bearer}`);

  beforeEach(() => {
    vi.clearAllMocks();

    callerRole = 'ADMIN';
    targetRole = 'DEVELOPPEUR';
    adminCount = 2;

    queryRawMock.mockResolvedValue([]);
    projectFindUniqueMock.mockResolvedValue({ id: PROJECT_ID });

    // Même mock pour l'appelant et la cible : on les distingue par l'identifiant.
    membershipFindUniqueMock.mockImplementation(async ({ where }) => {
      const { utilisateurId } = where.utilisateurId_projetId;
      if (utilisateurId === USER_ID) {
        return callerRole
          ? { role: callerRole, utilisateur: { email: 'admin@example.com' } }
          : null;
      }
      if (utilisateurId === TARGET_ID) {
        return targetRole
          ? { role: targetRole, utilisateur: { email: 'bob@example.com' } }
          : null;
      }
      return null;
    });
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

  describe('retrait valide', () => {
    it('retire le membre et répond 204 sans corps', async () => {
      const response = await del();

      expect(response.status).toBe(204);
      expect(response.text).toBe('');
      expect(membershipDeleteMock).toHaveBeenCalledOnce();
      expect(membershipDeleteMock.mock.calls[0][0]).toEqual({
        where: { utilisateurId_projetId: { utilisateurId: TARGET_ID, projetId: PROJECT_ID } },
      });
    });

    it.each(['DEVELOPPEUR', 'LECTEUR'])('retire un %s', async (role) => {
      targetRole = role;

      const response = await del();

      expect(response.status).toBe(204);
    });

    it('un Admin peut retirer un autre Admin quand il en reste au moins un (RG-16)', async () => {
      targetRole = 'ADMIN';
      adminCount = 2;

      const response = await del();

      expect(response.status).toBe(204);
      expect(membershipDeleteMock).toHaveBeenCalledOnce();
    });

    it("un Admin peut se retirer lui-même s'il y a un autre Admin", async () => {
      adminCount = 2;

      const response = await del(url(USER_ID));

      expect(response.status).toBe(204);
      expect(membershipDeleteMock.mock.calls[0][0].where.utilisateurId_projetId.utilisateurId).toBe(USER_ID);
    });

    it("enregistre le retrait dans le journal d'audit (US-10b, critère 5)", async () => {
      await del();

      expect(auditLogCreateMock).toHaveBeenCalledOnce();
      expect(auditLogCreateMock.mock.calls[0][0].data).toMatchObject({
        projetId: PROJECT_ID,
        auteurId: USER_ID,
        type: 'RETRAIT_MEMBRE',
        cible: 'bob@example.com',
        detail: 'Rôle : DEVELOPPEUR',
        resultat: 'REUSSI',
      });
    });

    it('verrouille le projet avant de lire les rôles et de supprimer', async () => {
      await del();

      expect(queryRawMock).toHaveBeenCalledOnce();
      expect(queryRawMock.mock.invocationCallOrder[0])
        .toBeLessThan(membershipFindUniqueMock.mock.invocationCallOrder[0]);
      expect(queryRawMock.mock.invocationCallOrder[0])
        .toBeLessThan(membershipDeleteMock.mock.invocationCallOrder[0]);
    });
  });

  describe("alerte des secrets à changer (CRY-28, RG-33)", () => {
    it('cherche les secrets révélés avec succès par la personne retirée, dans ce projet', async () => {
      await del();

      expect(auditLogFindManyMock).toHaveBeenCalledOnce();
      expect(auditLogFindManyMock.mock.calls[0][0]).toEqual({
        where: {
          projetId: PROJECT_ID,
          auteurId: TARGET_ID,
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

      await del();

      expect(alertCreateMock).toHaveBeenCalledOnce();
      expect(alertCreateMock.mock.calls[0][0]).toEqual({
        data: {
          projetId: PROJECT_ID,
          utilisateurId: TARGET_ID,
          secrets: { create: [{ secretId: SECRET_A }, { secretId: SECRET_B }] },
        },
      });
    });

    it("crée quand même une alerte (vide) si la personne n'a rien révélé", async () => {
      auditLogFindManyMock.mockResolvedValue([]);

      await del();

      expect(alertCreateMock).toHaveBeenCalledOnce();
      expect(alertCreateMock.mock.calls[0][0].data.secrets).toEqual({ create: [] });
    });

    it("déclenche l'alerte après le retrait effectif, dans la même transaction", async () => {
      await del();

      expect(transactionMock).toHaveBeenCalledOnce();
      expect(membershipDeleteMock.mock.invocationCallOrder[0])
        .toBeLessThan(alertCreateMock.mock.invocationCallOrder[0]);
    });

    it("annule tout (500) si la création de l'alerte échoue", async () => {
      alertCreateMock.mockRejectedValue(new Error('échec alerte'));

      const response = await del();

      expect(response.status).toBe(500);
    });
  });

  describe('non-Admin refusé (US-10b, critère 4)', () => {
    it.each(['DEVELOPPEUR', 'LECTEUR'])('refuse un %s : 403 et rien ne change', async (role) => {
      callerRole = role;

      const response = await del();

      expect(response.status).toBe(403);
      expect(response.body.error.message).toBe('Accès refusé : seul un Admin peut retirer un membre.');
      expect(membershipDeleteMock).not.toHaveBeenCalled();
      expect(alertCreateMock).not.toHaveBeenCalled();
    });

    it("refuse quelqu'un qui n'est pas membre du projet", async () => {
      callerRole = null;

      const response = await del();

      expect(response.status).toBe(403);
      expect(membershipDeleteMock).not.toHaveBeenCalled();
    });

    it('refuse (403) quand le projet n’existe pas', async () => {
      projectFindUniqueMock.mockResolvedValue(null);

      const response = await del();

      expect(response.status).toBe(403);
      expect(membershipDeleteMock).not.toHaveBeenCalled();
    });

    it('journalise la tentative refusée', async () => {
      callerRole = 'LECTEUR';

      await del();

      expect(auditLogCreateMock).toHaveBeenCalledOnce();
      expect(auditLogCreateMock.mock.calls[0][0].data).toMatchObject({
        type: 'RETRAIT_MEMBRE',
        auteurId: USER_ID,
        cible: TARGET_ID,
        resultat: 'REFUSE',
      });
    });

    it("ne cherche pas la cible avant d'avoir vérifié le droit (pas de fuite sur les membres)", async () => {
      callerRole = 'DEVELOPPEUR';

      await del();

      expect(membershipFindUniqueMock).toHaveBeenCalledOnce();
    });
  });

  describe('cible introuvable', () => {
    it("renvoie 404 si la personne n'est pas membre du projet", async () => {
      targetRole = null;

      const response = await del();

      expect(response.status).toBe(404);
      expect(response.body.error.message).toBe("Cet utilisateur n'est pas membre du projet.");
      expect(membershipDeleteMock).not.toHaveBeenCalled();
      expect(alertCreateMock).not.toHaveBeenCalled();
    });
  });

  describe('cas limites : dernier Admin et dernier membre (RG-10)', () => {
    it('refuse de retirer le dernier Admin (409)', async () => {
      targetRole = 'ADMIN';
      adminCount = 1;

      const response = await del();

      expect(response.status).toBe(409);
      expect(response.body.error.message).toBe('Un projet doit toujours avoir au moins un Admin.');
      expect(membershipDeleteMock).not.toHaveBeenCalled();
      expect(auditLogCreateMock).not.toHaveBeenCalled();
      expect(alertCreateMock).not.toHaveBeenCalled();
    });

    it("refuse que le seul membre du projet (donc seul Admin) se retire lui-même", async () => {
      adminCount = 1;

      const response = await del(url(USER_ID));

      expect(response.status).toBe(409);
      expect(membershipDeleteMock).not.toHaveBeenCalled();
    });

    it("ne compte pas les Admins quand on retire un Développeur ou un Lecteur", async () => {
      targetRole = 'LECTEUR';
      adminCount = 1;

      const response = await del();

      expect(response.status).toBe(204);
      expect(membershipCountMock).not.toHaveBeenCalled();
    });

    it('compte les Admins du bon projet', async () => {
      targetRole = 'ADMIN';

      await del();

      expect(membershipCountMock.mock.calls[0][0]).toEqual({
        where: { projetId: PROJECT_ID, role: 'ADMIN' },
      });
    });

    it("autorise de retirer le dernier membre non-Admin : l'Admin reste seul", async () => {
      targetRole = 'LECTEUR';
      adminCount = 1;

      const response = await del();

      expect(response.status).toBe(204);
    });
  });

  describe('paramètres invalides', () => {
    it("refuse un identifiant de membre qui n'est pas un UUID", async () => {
      const response = await del(url('pas-un-uuid'));

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it("refuse un identifiant de projet qui n'est pas un UUID", async () => {
      const response = await del(`/projects/pas-un-uuid/members/${TARGET_ID}`);

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });
  });

  describe('authentification', () => {
    it('refuse une requête sans jeton', async () => {
      const response = await request(app).delete(url());

      expect(response.status).toBe(401);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse un jeton invalide', async () => {
      const response = await del(url(), 'jeton.invalide.ici');

      expect(response.status).toBe(401);
    });
  });

  describe('erreur interne', () => {
    it('renvoie 500 sans détail si la base échoue', async () => {
      transactionMock.mockRejectedValue(new Error('connexion perdue : secret-interne'));

      const response = await del();

      expect(response.status).toBe(500);
      expect(JSON.stringify(response.body)).not.toContain('secret-interne');
    });
  });
});