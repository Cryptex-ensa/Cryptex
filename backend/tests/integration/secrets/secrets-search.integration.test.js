import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('INTEGRATION - Recherche de secrets avec PostgreSQL', () => {
  let admin; let projectId;
  const search = async (query) => {
    const response = await request(app).get(`/projects/${projectId}/secrets${query}`)
      .set('Authorization', admin.auth);
    expect(response.status).toBe(200);
    return response.body.secrets.map((s) => s.nom);
  };

  beforeAll(async () => {
    admin = await createActor('search-admin');
    const secret = (nom, environnement) => ({
      nom, environnement, valeurChiffree: 'x', iv: 'x', tag: 'x',
    });
    const project = await prisma.project.create({
      data: {
        nom: `SEARCH_${randomUUID()}`,
        memberships: { create: { utilisateurId: admin.id, role: 'ADMIN' } },
        secrets: {
          create: [
            secret('API_KEY', 'DEV'),
            secret('APIXKEY', 'DEV'),
            secret('API_PROD', 'PROD'),
          ],
        },
      },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id]);
    await prisma.$disconnect();
  });

  it("reste dans l'environnement de l'onglet", async () => {
    const names = await search('?env=PROD&q=api');
    expect(names).toEqual(['API_PROD']);
  });

  it('renvoie une liste vide si rien ne correspond', async () => {
    expect(await search('?env=DEV&q=introuvable')).toEqual([]);
  });

  it('traite _ comme un caractère normal', async () => {
    expect(await search('?env=DEV&q=API_K')).toEqual(['API_KEY']);
  });

  it('traite % comme un caractère normal', async () => {
    expect(await search('?env=DEV&q=%25')).toEqual([]);
  });
});