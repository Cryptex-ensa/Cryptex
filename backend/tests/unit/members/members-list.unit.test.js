import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

import { env } from '../../../src/config/env.js';

const {
  transactionMock,
  projectFindUniqueMock,
  membershipFindUniqueMock,
  membershipFindManyMock,
  auditLogCreateMock,
} = vi.hoisted(() => ({
  transactionMock: vi.fn(),
  projectFindUniqueMock: vi.fn(),
  membershipFindUniqueMock: vi.fn(),
  membershipFindManyMock: vi.fn(),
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
const OTHER_ID = '33333333-3333-4333-8333-333333333333';

const token = jwt.sign(
  { id: USER_ID },
  env.JWT_SECRET,
  { algorithm: 'HS256', expiresIn: '1h' }
);

const url = `/projects/${PROJECT_ID}/members`;

describe('UNIT - Lister les membres', () => {
  const get = (path = url, bearer = token) => request(app)
    .get(path)
    .set('Authorization', `Bearer ${bearer}`);

  beforeEach(() => {
    vi.clearAllMocks();

    projectFindUniqueMock.mockResolvedValue({ id: PROJECT_ID });
    membershipFindUniqueMock.mockResolvedValue({ role: 'LECTEUR' });
    membershipFindManyMock.mockResolvedValue([
      { role: 'ADMIN', utilisateur: { id: OTHER_ID, nom: 'Alice', email: 'alice@example.com' } },
      { role: 'LECTEUR', utilisateur: { id: USER_ID, nom: 'Bob', email: 'bob@example.com' } },
    ]);
    auditLogCreateMock.mockResolvedValue({});

    transactionMock.mockImplementation(async (callback) => callback({
      project: { findUnique: projectFindUniqueMock },
      membership: {
        findUnique: membershipFindUniqueMock,
        findMany: membershipFindManyMock,
      },
      auditLog: { create: auditLogCreateMock },
    }));
  });

  it('renvoie le rôle de l’appelant et la liste des membres', async () => {
    const response = await get();

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      role: 'LECTEUR',
      members: [
        { id: OTHER_ID, nom: 'Alice', email: 'alice@example.com', role: 'ADMIN' },
        { id: USER_ID, nom: 'Bob', email: 'bob@example.com', role: 'LECTEUR' },
      ],
    });
  });

  it.each(['ADMIN', 'DEVELOPPEUR', 'LECTEUR'])('autorise un membre %s à voir la liste', async (role) => {
    membershipFindUniqueMock.mockResolvedValue({ role });

    const response = await get();

    expect(response.status).toBe(200);
    expect(response.body.role).toBe(role);
  });

  it('ne renvoie aucun champ sensible (mot de passe, etc.)', async () => {
    membershipFindManyMock.mockResolvedValue([
      {
        role: 'ADMIN',
        utilisateur: { id: OTHER_ID, nom: 'Alice', email: 'alice@example.com', motDePasseHash: 'secret-hash' },
      },
    ]);

    const response = await get();

    expect(JSON.stringify(response.body)).not.toContain('secret-hash');
    expect(Object.keys(response.body.members[0]).sort()).toEqual(['email', 'id', 'nom', 'role']);
  });

  it('refuse un non-membre (403) et journalise le refus', async () => {
    membershipFindUniqueMock.mockResolvedValue(null);

    const response = await get();

    expect(response.status).toBe(403);
    expect(membershipFindManyMock).not.toHaveBeenCalled();
    expect(auditLogCreateMock.mock.calls[0][0].data).toMatchObject({
      type: 'ACCES_PROJET',
      resultat: 'REFUSE',
    });
  });

  it('refuse (403) un projet inexistant', async () => {
    projectFindUniqueMock.mockResolvedValue(null);

    const response = await get();

    expect(response.status).toBe(403);
  });

  it("refuse un identifiant de projet qui n'est pas un UUID", async () => {
    const response = await get('/projects/pas-un-uuid/members');

    expect(response.status).toBe(400);
    expect(transactionMock).not.toHaveBeenCalled();
  });

  it('refuse une requête sans jeton', async () => {
    const response = await request(app).get(url);

    expect(response.status).toBe(401);
  });

  it('renvoie 500 sans détail si la base échoue', async () => {
    transactionMock.mockRejectedValue(new Error('detail-interne'));

    const response = await get();

    expect(response.status).toBe(500);
    expect(JSON.stringify(response.body)).not.toContain('detail-interne');
  });
});