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
  membershipUpdateMock,
  auditLogCreateMock,
  notificationCreateMock,
} = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  queryRawMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  membershipFindUniqueMock: vi.fn(),
  membershipCountMock: vi.fn(),
  membershipUpdateMock: vi.fn(),
  auditLogCreateMock: vi.fn(),
  notificationCreateMock: vi.fn(),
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

const token = jwt.sign(
  { id: USER_ID },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
);

const url = (userId = TARGET_ID) => `/projects/${PROJECT_ID}/members/${userId}`;

describe('UNIT - Changer le rôle d’un membre', () => {
  // Rôle de la personne connectée (null = non membre) et rôle actuel de la cible (null = non membre).
  let callerRole;
  let targetRole;
  let adminCount;

  const put = (body, { path = url(), bearer = token } = {}) => request(app)
    .put(path)
    .set('Authorization', `Bearer ${bearer}`)
    .send(body);

  beforeEach(() => {
    vi.clearAllMocks();

    callerRole = 'ADMIN';
    targetRole = 'LECTEUR';
    adminCount = 2;

    queryRawMock.mockResolvedValue([]);
    projectFindUniqueMock.mockResolvedValue({ id: PROJECT_ID, nom: 'Projet Alpha' });

    // Même mock pour l'appelant et la cible : on les distingue par l'identifiant.
    membershipFindUniqueMock.mockImplementation(async ({ where }) => {
      const { utilisateurId } = where.utilisateurId_projetId;
      if (utilisateurId === USER_ID) return callerRole ? { role: callerRole } : null;
      if (utilisateurId === TARGET_ID) {
        return targetRole
          ? { role: targetRole, utilisateur: { email: 'bob@example.com' } }
          : null;
      }
      return null;
    });
    membershipCountMock.mockImplementation(async () => adminCount);
    membershipUpdateMock.mockResolvedValue({});
    auditLogCreateMock.mockResolvedValue({});
    notificationCreateMock.mockResolvedValue({});

    transactionMock.mockImplementation(async (callback) => callback({
      $queryRaw: queryRawMock,
      project: { findUnique: projectFindUniqueMock },
      membership: {
        findUnique: membershipFindUniqueMock,
        count: membershipCountMock,
        update: membershipUpdateMock,
      },
      auditLog: { create: auditLogCreateMock },
      notification: { create: notificationCreateMock },
    }));
  });

  describe('changement valide', () => {
    it('change le rôle et renvoie { utilisateurId, role }', async () => {
      const response = await put({ role: 'DEVELOPPEUR' });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ utilisateurId: TARGET_ID, role: 'DEVELOPPEUR' });
      expect(membershipUpdateMock).toHaveBeenCalledOnce();
      expect(membershipUpdateMock.mock.calls[0][0]).toEqual({
        where: { utilisateurId_projetId: { utilisateurId: TARGET_ID, projetId: PROJECT_ID } },
        data: { role: 'DEVELOPPEUR' },
      });
    });

    it.each([
      ['LECTEUR', 'DEVELOPPEUR'],
      ['LECTEUR', 'ADMIN'],
      ['DEVELOPPEUR', 'ADMIN'],
      ['DEVELOPPEUR', 'LECTEUR'],
      ['ADMIN', 'DEVELOPPEUR'],
      ['ADMIN', 'LECTEUR'],
    ])('autorise le passage de %s à %s', async (from, to) => {
      targetRole = from;

      const response = await put({ role: to });

      expect(response.status).toBe(200);
      expect(response.body.role).toBe(to);
    });

    it("enregistre l'ancien et le nouveau rôle dans le journal d'audit (US-10a, critère 5)", async () => {
      await put({ role: 'ADMIN' });

      expect(auditLogCreateMock).toHaveBeenCalledOnce();
      expect(auditLogCreateMock.mock.calls[0][0].data).toMatchObject({
        projetId: PROJECT_ID,
        auteurId: USER_ID,
        type: 'CHANGEMENT_ROLE',
        cible: 'bob@example.com',
        detail: 'Ancien rôle : LECTEUR → Nouveau rôle : ADMIN',
        resultat: 'REUSSI',
      });
    });

    it('notifie la personne concernée (ROLE_CHANGE)', async () => {
      await put({ role: 'DEVELOPPEUR' });

      expect(notificationCreateMock).toHaveBeenCalledOnce();
      expect(notificationCreateMock.mock.calls[0][0].data).toEqual({
        utilisateurId: TARGET_ID,
        type: 'ROLE_CHANGE',
        message: 'Votre rôle dans le projet « Projet Alpha » est passé de LECTEUR à DEVELOPPEUR.',
      });
    });

    it("ne notifie pas l'Admin qui change son propre rôle", async () => {
      membershipFindUniqueMock.mockImplementation(async ({ where }) => (
        where.utilisateurId_projetId.utilisateurId === USER_ID
          ? { role: 'ADMIN', utilisateur: { email: 'admin@example.com' } }
          : null
      ));

      const response = await put({ role: 'LECTEUR' }, { path: url(USER_ID) });

      expect(response.status).toBe(200);
      expect(notificationCreateMock).not.toHaveBeenCalled();
    });

    it('ne fait rien (200) si la personne a déjà ce rôle', async () => {
      targetRole = 'DEVELOPPEUR';

      const response = await put({ role: 'DEVELOPPEUR' });

      expect(response.status).toBe(200);
      expect(membershipUpdateMock).not.toHaveBeenCalled();
      expect(auditLogCreateMock).not.toHaveBeenCalled();
      expect(notificationCreateMock).not.toHaveBeenCalled();
    });

    it('verrouille le projet avant de lire les rôles et de modifier', async () => {
      await put({ role: 'DEVELOPPEUR' });

      expect(queryRawMock).toHaveBeenCalledOnce();
      expect(queryRawMock.mock.invocationCallOrder[0])
        .toBeLessThan(membershipFindUniqueMock.mock.invocationCallOrder[0]);
      expect(queryRawMock.mock.invocationCallOrder[0])
        .toBeLessThan(membershipUpdateMock.mock.invocationCallOrder[0]);
    });
  });

  describe('données invalides', () => {
    it.each([
      ['un rôle inconnu', 'ROOT'],
      ['un rôle en minuscules', 'admin'],
      ['un rôle vide', ''],
      ['un nombre', 1],
      ['null', null],
    ])('refuse %s', async (_label, role) => {
      const response = await put({ role });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse un corps sans rôle', async () => {
      const response = await put({});

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse un champ en trop dans le corps', async () => {
      const response = await put({ role: 'ADMIN', utilisateurId: USER_ID });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it("refuse un identifiant de membre qui n'est pas un UUID", async () => {
      const response = await put({ role: 'ADMIN' }, { path: url('pas-un-uuid') });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it("refuse un identifiant de projet qui n'est pas un UUID", async () => {
      const response = await put(
        { role: 'ADMIN' },
        { path: `/projects/pas-un-uuid/members/${TARGET_ID}` },
      );

      expect(response.status).toBe(400);
    });
  });

  describe('authentification', () => {
    it('refuse une requête sans jeton', async () => {
      const response = await request(app).put(url()).send({ role: 'ADMIN' });

      expect(response.status).toBe(401);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse un jeton invalide', async () => {
      const response = await put({ role: 'ADMIN' }, { bearer: 'jeton.invalide.ici' });

      expect(response.status).toBe(401);
    });
  });

  describe('non-Admin refusé (RG-09, US-10a critère 4)', () => {
    it.each(['DEVELOPPEUR', 'LECTEUR'])('refuse un %s : 403 et rien ne change', async (role) => {
      callerRole = role;

      const response = await put({ role: 'ADMIN' });

      expect(response.status).toBe(403);
      expect(response.body.error.message).toBe('Accès refusé : seul un Admin peut changer un rôle.');
      expect(membershipUpdateMock).not.toHaveBeenCalled();
      expect(notificationCreateMock).not.toHaveBeenCalled();
    });

    it("refuse quelqu'un qui n'est pas membre du projet", async () => {
      callerRole = null;

      const response = await put({ role: 'ADMIN' });

      expect(response.status).toBe(403);
      expect(membershipUpdateMock).not.toHaveBeenCalled();
    });

    it('refuse (403) quand le projet n’existe pas', async () => {
      projectFindUniqueMock.mockResolvedValue(null);

      const response = await put({ role: 'ADMIN' });

      expect(response.status).toBe(403);
    });

    it('journalise la tentative refusée', async () => {
      callerRole = 'DEVELOPPEUR';

      await put({ role: 'ADMIN' });

      expect(auditLogCreateMock).toHaveBeenCalledOnce();
      expect(auditLogCreateMock.mock.calls[0][0].data).toMatchObject({
        type: 'CHANGEMENT_ROLE',
        auteurId: USER_ID,
        cible: TARGET_ID,
        resultat: 'REFUSE',
      });
    });

    it("ne cherche pas la cible avant d'avoir vérifié le droit (pas de fuite sur les membres)", async () => {
      callerRole = 'LECTEUR';

      await put({ role: 'ADMIN' });

      expect(membershipFindUniqueMock).toHaveBeenCalledOnce();
    });
  });

  describe('cible introuvable', () => {
    it("renvoie 404 si la personne n'est pas membre du projet", async () => {
      targetRole = null;

      const response = await put({ role: 'DEVELOPPEUR' });

      expect(response.status).toBe(404);
      expect(response.body.error.message).toBe("Cet utilisateur n'est pas membre du projet.");
      expect(membershipUpdateMock).not.toHaveBeenCalled();
    });
  });

  describe('dernier Admin protégé (RG-10)', () => {
    it.each(['DEVELOPPEUR', 'LECTEUR'])('refuse de rétrograder le dernier Admin en %s', async (role) => {
      targetRole = 'ADMIN';
      adminCount = 1;

      const response = await put({ role });

      expect(response.status).toBe(409);
      expect(response.body.error.message).toBe('Un projet doit toujours avoir au moins un Admin.');
      expect(membershipUpdateMock).not.toHaveBeenCalled();
      expect(auditLogCreateMock).not.toHaveBeenCalled();
      expect(notificationCreateMock).not.toHaveBeenCalled();
    });

    it('refuse que le seul Admin se rétrograde lui-même', async () => {
      adminCount = 1;
      membershipFindUniqueMock.mockImplementation(async ({ where }) => (
        where.utilisateurId_projetId.utilisateurId === USER_ID
          ? { role: 'ADMIN', utilisateur: { email: 'admin@example.com' } }
          : null
      ));

      const response = await put({ role: 'LECTEUR' }, { path: url(USER_ID) });

      expect(response.status).toBe(409);
      expect(membershipUpdateMock).not.toHaveBeenCalled();
    });

    it("autorise de rétrograder un Admin quand il en reste un autre", async () => {
      targetRole = 'ADMIN';
      adminCount = 2;

      const response = await put({ role: 'LECTEUR' });

      expect(response.status).toBe(200);
      expect(membershipUpdateMock).toHaveBeenCalledOnce();
    });

    it('ne compte pas les Admins quand on promeut quelqu’un en Admin', async () => {
      adminCount = 1;

      const response = await put({ role: 'ADMIN' });

      expect(response.status).toBe(200);
      expect(membershipCountMock).not.toHaveBeenCalled();
    });

    it('compte les Admins du bon projet', async () => {
      targetRole = 'ADMIN';

      await put({ role: 'LECTEUR' });

      expect(membershipCountMock.mock.calls[0][0]).toEqual({
        where: { projetId: PROJECT_ID, role: 'ADMIN' },
      });
    });
  });

  describe('erreur interne', () => {
    it('renvoie 500 sans détail si la base échoue', async () => {
      transactionMock.mockRejectedValue(new Error('connexion perdue : secret-interne'));

      const response = await put({ role: 'ADMIN' });

      expect(response.status).toBe(500);
      expect(JSON.stringify(response.body)).not.toContain('secret-interne');
    });
  });
});