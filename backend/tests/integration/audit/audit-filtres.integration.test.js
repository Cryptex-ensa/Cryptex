import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe('INTEGRATION - Filtres du journal avec PostgreSQL', () => {
  let admin; let other; let projectId;

  // Chaque consultation ajoute une ligne : on ne garde que les lignes L1 à L5.
  const list = async (query = {}) => {
    const response = await request(app).get(`/projects/${projectId}/audit`)
      .query(query).set('Authorization', admin.auth);
    expect(response.status).toBe(200);
    return response.body.actions.map((a) => a.cible).filter((cible) => /^L\d$/.test(cible));
  };

  beforeAll(async () => {
    admin = await createActor('filtre-admin');
    other = await createActor('filtre-other');
    const project = await prisma.project.create({
      data: {
        nom: `FILTRE_${randomUUID()}`,
        memberships: { create: { utilisateurId: admin.id, role: 'ADMIN' } },
      },
    });
    projectId = project.id;
    const row = (cible, auteur, type, environnement, resultat, date) => ({
      projetId: projectId, auteurId: auteur.id, cible, type, environnement, resultat,
      dateHeure: new Date(date),
    });
    await prisma.auditLog.createMany({
      data: [
        row('L1', admin, 'AJOUT_SECRET', 'DEV', 'REUSSI', '2026-01-10T10:00:00.000Z'),
        row('L2', other, 'REVELATION_SECRET', 'PROD', 'REUSSI', '2026-01-11T00:00:00.000Z'),
        row('L3', other, 'REVELATION_SECRET', 'DEV', 'REUSSI', '2026-01-11T23:59:59.999Z'),
        row('L4', other, 'REVELATION_SECRET', 'PROD', 'REFUSE', '2026-01-12T00:00:00.000Z'),
        row('L5', admin, 'AJOUT_MEMBRE', null, 'REUSSI', '2026-01-13T10:00:00.000Z'),
      ],
    });
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id, other.id]);
    await prisma.$disconnect();
  });

  it('filtre par type', async () => {
    expect(await list({ type: 'REVELATION_SECRET' })).toEqual(['L4', 'L3', 'L2']);
  });

  it('filtre par auteur', async () => {
    expect(await list({ auteur: other.id })).toEqual(['L4', 'L3', 'L2']);
  });

  it('filtre par environnement', async () => {
    expect(await list({ env: 'DEV' })).toEqual(['L3', 'L1']);
  });

  it('filtre par résultat', async () => {
    expect(await list({ resultat: 'REFUSE' })).toEqual(['L4']);
  });

  it('filtre par période, journées de début et de fin incluses', async () => {
    expect(await list({ du: '2026-01-11', au: '2026-01-11' })).toEqual(['L3', 'L2']);
  });

  it('combine plusieurs filtres, et total suit le filtre', async () => {
    const { body } = await request(app).get(`/projects/${projectId}/audit`)
      .query({ type: 'REVELATION_SECRET', env: 'PROD', resultat: 'REUSSI' })
      .set('Authorization', admin.auth);
    expect(body.total).toBe(1);
    expect(body.actions.map((a) => a.cible)).toEqual(['L2']);
  });

  it('combine filtres et pagination', async () => {
    expect(await list({ type: 'REVELATION_SECRET', limite: 2, page: 2 })).toEqual(['L2']);
  });

  it('aucune correspondance : liste vide et total à 0', async () => {
    const { status, body } = await request(app).get(`/projects/${projectId}/audit`)
      .query({ type: 'SUPPRESSION_SECRET' }).set('Authorization', admin.auth);
    expect(status).toBe(200);
    expect(body).toEqual({ actions: [], total: 0 });
  });

  it('réinitialisation : sans filtre, tout revient', async () => {
    expect(await list()).toEqual(['L5', 'L4', 'L3', 'L2', 'L1']);
  });
});