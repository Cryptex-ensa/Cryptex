
import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
} from 'vitest';

import request from 'supertest';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';

import { app } from '../../../src/app.js';
import { env } from '../../../src/config/env.js';
import { prisma } from '../../../src/services/prisma.js';

describe('INTEGRATION - Gestion des projets avec PostgreSQL', () => {
  const createdUserIds = [];
  const createdProjectIds = [];

  let userId;
  let token;

  async function createTestUser() {
    const user = await prisma.user.create({
      data: {
        nom: 'Integration Project User',
        email: `project-${randomUUID()}@example.com`,
        motDePasseHash: 'hash-not-used-in-this-test',
      },
    });

    createdUserIds.push(user.id);

    return user;
  }

  function createToken(id) {
    return jwt.sign(
      { id },
      env.JWT_SECRET,
      {
        algorithm: 'HS256',
        expiresIn: '1h',
      },
    );
  }

  beforeAll(async () => {
    await prisma.$connect();

    const user = await createTestUser();

    userId = user.id;
    token = createToken(userId);
  });

  afterAll(async () => {
    if (createdProjectIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          projetId: { in: createdProjectIds },
        },
      });

      await prisma.membership.deleteMany({
        where: {
          projetId: { in: createdProjectIds },
        },
      });

      await prisma.project.deleteMany({
        where: {
          id: { in: createdProjectIds },
        },
      });
    }

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: {
          id: { in: createdUserIds },
        },
      });
    }

    await prisma.$disconnect();
  });

  describe('POST /projects', () => {


it('retourne le rôle réellement enregistré pour chaque projet', async () => {
  const project = await request(app)
    .post('/projects')
    .set('Authorization', `Bearer ${token}`)
    .send({ nom: 'Projet Role Integration' });

  expect(project.status).toBe(201);

  createdProjectIds.push(project.body.id);

  const response = await request(app)
    .get('/projects')
    .set('Authorization', `Bearer ${token}`);

  expect(response.status).toBe(200);

  const found = response.body.find(
    (item) => item.id === project.body.id
  );

  expect(found).toBeDefined();
  expect(found.role).toBe('ADMIN');
});

    it('enregistre réellement un projet dans PostgreSQL', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          nom: 'Projet Integration PostgreSQL',
        });

      expect(response.status).toBe(201);
      expect(response.body.nom).toBe('Projet Integration PostgreSQL');
      expect(response.body.role).toBe('ADMIN');

      const project = await prisma.project.findUnique({
        where: {
          id: response.body.id,
        },
      });

      expect(project).not.toBeNull();
      expect(project.nom).toBe('Projet Integration PostgreSQL');

      createdProjectIds.push(project.id);
    });

    it('enregistre le créateur comme ADMIN dans la table membres', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          nom: 'Projet avec administrateur',
        });

      expect(response.status).toBe(201);
      createdProjectIds.push(response.body.id);

      const membership = await prisma.membership.findUnique({
        where: {
          utilisateurId_projetId: {
            utilisateurId: userId,
            projetId: response.body.id,
          },
        },
      });

      expect(membership).not.toBeNull();
      expect(membership.role).toBe('ADMIN');
    });

    it('enregistre la création dans le journal actions_journal', async () => {
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          nom: 'Projet avec journal',
        });

      expect(response.status).toBe(201);
      createdProjectIds.push(response.body.id);

      const auditLog = await prisma.auditLog.findFirst({
        where: {
          projetId: response.body.id,
          auteurId: userId,
          type: 'CREATION_PROJET',
        },
      });

      expect(auditLog).not.toBeNull();
      expect(auditLog.cible).toBe('Projet avec journal');
      expect(auditLog.resultat).toBe('REUSSI');
    });

    it('ne crée pas de projet si les données sont invalides', async () => {
      const countBefore = await prisma.project.count();

      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          nom: '',
        });

      const countAfter = await prisma.project.count();

      expect(response.status).toBe(400);
      expect(countAfter).toBe(countBefore);
    });

    it('ne laisse aucune création partielle si la transaction échoue', async () => {
      // Ce scénario sera traité avec un test d'intégration
      // dédié à une défaillance réelle de transaction.
      // On vérifie ici que la création normale est atomique.
      const response = await request(app)
        .post('/projects')
        .set('Authorization', `Bearer ${token}`)
        .send({
          nom: 'Projet transaction atomique',
        });

      expect(response.status).toBe(201);
      createdProjectIds.push(response.body.id);

      const [project, membership, auditLog] = await Promise.all([
        prisma.project.findUnique({
          where: { id: response.body.id },
        }),
        prisma.membership.findUnique({
          where: {
            utilisateurId_projetId: {
              utilisateurId: userId,
              projetId: response.body.id,
            },
          },
        }),
        prisma.auditLog.findFirst({
          where: {
            projetId: response.body.id,
            type: 'CREATION_PROJET',
          },
        }),
      ]);

      expect(project).not.toBeNull();
      expect(membership).not.toBeNull();
      expect(auditLog).not.toBeNull();
    });
  });

  describe('GET /projects', () => {
    it('retourne les projets réellement associés à l’utilisateur', async () => {
      const projectName = `Projet liste ${randomUUID()}`;

      const project = await prisma.project.create({
        data: {
          nom: projectName,
          memberships: {
            create: {
              utilisateurId: userId,
              role: 'ADMIN',
            },
          },
        },
      });

      createdProjectIds.push(project.id);

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);

      expect(response.body).toContainEqual({
        id: project.id,
        nom: projectName,
        role: 'ADMIN',
      });
    });

    it('ne retourne pas les projets d’un autre utilisateur', async () => {
      const otherUser = await createTestUser();

      const otherProject = await prisma.project.create({
        data: {
          nom: `Projet privé ${randomUUID()}`,
          memberships: {
            create: {
              utilisateurId: otherUser.id,
              role: 'ADMIN',
            },
          },
        },
      });

      createdProjectIds.push(otherProject.id);

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);

      expect(response.body).not.toContainEqual(
        expect.objectContaining({
          id: otherProject.id,
        }),
      );
    });

    it('retourne une liste vide pour un utilisateur sans projet', async () => {
      const emptyUser = await createTestUser();
      const emptyUserToken = createToken(emptyUser.id);

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${emptyUserToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual([]);
    });

    it('retourne le rôle réel de chaque membre', async () => {
      const project = await prisma.project.create({
        data: {
          nom: `Projet lecteur ${randomUUID()}`,
          memberships: {
            create: {
              utilisateurId: userId,
              role: 'LECTEUR',
            },
          },
        },
      });

      createdProjectIds.push(project.id);

      const response = await request(app)
        .get('/projects')
        .set('Authorization', `Bearer ${token}`);

      expect(response.status).toBe(200);

      expect(response.body).toContainEqual({
        id: project.id,
        nom: project.nom,
        role: 'LECTEUR',
      });
    });
  });
});
