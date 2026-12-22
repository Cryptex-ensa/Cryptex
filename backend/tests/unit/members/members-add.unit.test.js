import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

import { env } from '../../../src/config/env.js';

const {
  transactionMock,
  projectFindUniqueMock,
  membershipFindUniqueMock,
  membershipCreateMock,
  userFindUniqueMock,
  auditLogCreateMock,
} = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  membershipFindUniqueMock: vi.fn(),
  membershipCreateMock: vi.fn(),
  userFindUniqueMock: vi.fn(),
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
const TARGET_ID = '33333333-3333-4333-8333-333333333333';

const token = jwt.sign(
  { id: USER_ID },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
);

const url = `/projects/${PROJECT_ID}/members`;
const validMember = { email: 'bob@example.com', role: 'LECTEUR' };

describe('UNIT - Ajouter un membre', () => {
  // Rôle de la personne connectée dans le projet (null = non membre).
  let callerRole;
  // Adhésion déjà existante de la personne qu'on veut ajouter (null = pas encore membre).
  let targetMembership;

  const post = (body, bearer = token) => request(app)
    .post(url)
    .set('Authorization', `Bearer ${bearer}`)
    .send(body);

  beforeEach(() => {
    vi.clearAllMocks();

    callerRole = 'ADMIN';
    targetMembership = null;

    projectFindUniqueMock.mockResolvedValue({ id: PROJECT_ID });

    // Le même mock sert pour l'appelant et pour la personne ajoutée : on les distingue par l'id.
    membershipFindUniqueMock.mockImplementation(async ({ where }) => {
      const { utilisateurId } = where.utilisateurId_projetId;
      if (utilisateurId === USER_ID) return callerRole ? { role: callerRole } : null;
      if (utilisateurId === TARGET_ID) return targetMembership;
      return null;
    });

    userFindUniqueMock.mockResolvedValue({
      id: TARGET_ID,
      nom: 'Bob',
      email: 'bob@example.com',
    });

    membershipCreateMock.mockResolvedValue({});
    auditLogCreateMock.mockResolvedValue({});

    transactionMock.mockImplementation(async (callback) => callback({
      project: { findUnique: projectFindUniqueMock },
      membership: {
        findUnique: membershipFindUniqueMock,
        create: membershipCreateMock,
      },
      user: { findUnique: userFindUniqueMock },
      auditLog: { create: auditLogCreateMock },
      notification: { create: vi.fn() },
    }));
  });

  describe('ajout valide', () => {
    it('ajoute un membre avec un e-mail et un rôle valides', async () => {
      const response = await post(validMember);

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        id: TARGET_ID,
        nom: 'Bob',
        email: 'bob@example.com',
        role: 'LECTEUR',
      });
      expect(membershipCreateMock).toHaveBeenCalledOnce();
      expect(membershipCreateMock.mock.calls[0][0].data).toEqual({
        utilisateurId: TARGET_ID,
        projetId: PROJECT_ID,
        role: 'LECTEUR',
      });
    });

    it.each(['ADMIN', 'DEVELOPPEUR', 'LECTEUR'])('accepte le rôle %s', async (role) => {
      const response = await post({ ...validMember, role });

      expect(response.status).toBe(201);
      expect(response.body.role).toBe(role);
    });

    it("normalise l'e-mail (espaces et majuscules) avant de chercher le compte", async () => {
      const response = await post({ email: '  Bob@Example.COM  ', role: 'DEVELOPPEUR' });

      expect(response.status).toBe(201);
      expect(userFindUniqueMock.mock.calls[0][0].where).toEqual({ email: 'bob@example.com' });
    });

    it("enregistre l'ajout dans le journal d'audit (RG-27)", async () => {
      await post(validMember);

      expect(auditLogCreateMock).toHaveBeenCalledOnce();
      expect(auditLogCreateMock.mock.calls[0][0].data).toMatchObject({
        projetId: PROJECT_ID,
        auteurId: USER_ID,
        type: 'AJOUT_MEMBRE',
        cible: 'bob@example.com',
        resultat: 'REUSSI',
      });
    });
  });

  describe('rôle invalide', () => {
    it.each([
      ['un rôle inconnu', 'ROOT'],
      ['un rôle en minuscules', 'admin'],
      ['un rôle vide', ''],
      ['un nombre', 1],
      ['null', null],
    ])('refuse %s', async (_label, role) => {
      const response = await post({ email: 'bob@example.com', role });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse un corps sans rôle', async () => {
      const response = await post({ email: 'bob@example.com' });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });
  });

  describe('e-mail invalide', () => {
    it.each([
      ['sans arobase', 'bob.example.com'],
      ['vide', ''],
      ['uniquement des espaces', '   '],
      ['trop long', `${'a'.repeat(320)}@example.com`],
      ['un nombre', 42],
    ])('refuse un e-mail %s', async (_label, email) => {
      const response = await post({ email, role: 'LECTEUR' });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse un corps sans e-mail', async () => {
      const response = await post({ role: 'LECTEUR' });

      expect(response.status).toBe(400);
    });
  });

  describe('corps et paramètres invalides', () => {
    it('refuse un champ en trop dans le corps', async () => {
      const response = await post({ ...validMember, utilisateurId: TARGET_ID });

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it("refuse un identifiant de projet qui n'est pas un UUID", async () => {
      const response = await request(app)
        .post('/projects/pas-un-uuid/members')
        .set('Authorization', `Bearer ${token}`)
        .send(validMember);

      expect(response.status).toBe(400);
      expect(transactionMock).not.toHaveBeenCalled();
    });
  });

  describe('authentification', () => {
    it('refuse une requête sans jeton', async () => {
      const response = await request(app).post(url).send(validMember);

      expect(response.status).toBe(401);
      expect(transactionMock).not.toHaveBeenCalled();
    });

    it('refuse un jeton invalide', async () => {
      const response = await post(validMember, 'jeton.invalide.ici');

      expect(response.status).toBe(401);
    });
  });

  describe('droits (RG-09, RG-13)', () => {
    it.each(['DEVELOPPEUR', 'LECTEUR'])('refuse un %s : 403 et rien n’est créé', async (role) => {
      callerRole = role;

      const response = await post(validMember);

      expect(response.status).toBe(403);
      expect(membershipCreateMock).not.toHaveBeenCalled();
    });

    it('refuse un utilisateur qui n’est pas membre du projet', async () => {
      callerRole = null;

      const response = await post(validMember);

      expect(response.status).toBe(403);
      expect(membershipCreateMock).not.toHaveBeenCalled();
    });

    it('refuse (403) quand le projet n’existe pas, sans révéler son absence', async () => {
      projectFindUniqueMock.mockResolvedValue(null);

      const response = await post(validMember);

      expect(response.status).toBe(403);
      expect(membershipCreateMock).not.toHaveBeenCalled();
    });

    it('journalise la tentative refusée (RG-28)', async () => {
      callerRole = 'DEVELOPPEUR';

      await post(validMember);

      expect(auditLogCreateMock).toHaveBeenCalledOnce();
      expect(auditLogCreateMock.mock.calls[0][0].data).toMatchObject({
        type: 'AJOUT_MEMBRE',
        auteurId: USER_ID,
        resultat: 'REFUSE',
      });
    });

    it('vérifie le droit Admin avant de chercher le compte (pas de fuite d’existence)', async () => {
      callerRole = 'LECTEUR';

      await post(validMember);

      expect(userFindUniqueMock).not.toHaveBeenCalled();
    });
  });

  describe('e-mail inexistant', () => {
    it('renvoie 404 avec le message attendu', async () => {
      userFindUniqueMock.mockResolvedValue(null);

      const response = await post({ email: 'inconnu@example.com', role: 'LECTEUR' });

      expect(response.status).toBe(404);
      expect(response.body.error.message).toBe('Aucun compte avec cet e-mail.');
      expect(membershipCreateMock).not.toHaveBeenCalled();
    });
  });

  describe('erreur interne', () => {
    it('renvoie 500 sans détail si la base échoue', async () => {
      transactionMock.mockRejectedValue(new Error('connexion perdue : secret-interne'));

      const response = await post(validMember);

      expect(response.status).toBe(500);
      expect(JSON.stringify(response.body)).not.toContain('secret-interne');
    });
  });
    describe('déjà membre (RG-12)', () => {
    it.each(['ADMIN', 'DEVELOPPEUR', 'LECTEUR'])('renvoie 409 si la personne est déjà %s', async (existingRole) => {
      targetMembership = { id: 'membership-existant', role: existingRole };

      const response = await post({ email: 'bob@example.com', role: 'ADMIN' });

      expect(response.status).toBe(409);
      expect(response.body.error.message).toBe('Cet utilisateur est déjà membre du projet.');
    });

    it('ne crée aucune adhésion et ne journalise aucun succès', async () => {
      targetMembership = { id: 'membership-existant', role: 'LECTEUR' };

      await post(validMember);

      expect(membershipCreateMock).not.toHaveBeenCalled();
      expect(auditLogCreateMock).not.toHaveBeenCalled();
    });

    it("un Admin ne peut pas se ré-ajouter lui-même avec un autre rôle (RG-09)", async () => {
      userFindUniqueMock.mockResolvedValue({ id: USER_ID, nom: 'Admin', email: 'admin@example.com' });

      const response = await post({ email: 'admin@example.com', role: 'LECTEUR' });

      expect(response.status).toBe(409);
      expect(membershipCreateMock).not.toHaveBeenCalled();
    });

    it('renvoie 409 si la contrainte unique de la base se déclenche (requêtes simultanées)', async () => {
      membershipCreateMock.mockRejectedValue(
        Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
      );

      const response = await post(validMember);

      expect(response.status).toBe(409);
      expect(response.body.error.message).toBe('Cet utilisateur est déjà membre du projet.');
    });

    it('un non-Admin reçoit 403 et non 409 (on ne révèle pas qui est membre)', async () => {
      callerRole = 'DEVELOPPEUR';
      targetMembership = { id: 'membership-existant', role: 'LECTEUR' };

      const response = await post(validMember);

      expect(response.status).toBe(403);
    });
  });
});