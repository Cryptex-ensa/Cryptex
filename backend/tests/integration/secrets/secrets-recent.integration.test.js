import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('INTEGRATION - Secrets modifiés récemment avec PostgreSQL', () => {
  let admin; let projectId;
  const daysAgo = (days) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  beforeAll(async () => {
    admin = await createActor('recent-admin');
    const secret = (nom, dateModification) => ({
      nom, environnement: 'DEV', valeurChiffree: 'x', iv: 'x', tag: 'x', dateModification,
    });
    const project = await prisma.project.create({
      data: {
        nom: `RECENT_${randomUUID()}`,
        memberships: { create: { utilisateurId: admin.id, role: 'ADMIN' } },
        secrets: { create: [secret('A_SIX_JOURS', daysAgo(6)), secret('B_HUIT_JOURS', daysAgo(8))] },
      },
    });
    projectId = project.id;
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id]);
    await prisma.$disconnect();
  });

  it('6 jours : date renvoyée ; 8 jours : plus de date', async () => {
    const response = await request(app).get(`/projects/${projectId}/secrets?env=DEV`)
      .set('Authorization', admin.auth);
    const [recent, old] = response.body.secrets;
    expect(recent).toHaveProperty('modifieLe');
    expect(old).not.toHaveProperty('modifieLe');
  });

  const list = (query) => request(app).get(`/projects/${projectId}/secrets${query}`)
    .set('Authorization', admin.auth);
  const names = (response) => response.body.secrets.map((s) => s.nom);

  it('recents=true garde seulement les secrets récents', async () => {
    expect(names(await list('?recents=true'))).toEqual(['A_SIX_JOURS']);
  });

  it('recents=false renvoie tous les secrets', async () => {
    expect(names(await list('?recents=false'))).toEqual(['A_SIX_JOURS', 'B_HUIT_JOURS']);
  });

  it('se combine avec la recherche et l’environnement', async () => {
    expect(names(await list('?env=DEV&q=huit&recents=true'))).toEqual([]);
    expect(names(await list('?env=DEV&q=six&recents=true'))).toEqual(['A_SIX_JOURS']);
  });

  it('répond 400 pour une valeur invalide', async () => {
    expect((await list('?recents=oui')).status).toBe(400);
  });
});