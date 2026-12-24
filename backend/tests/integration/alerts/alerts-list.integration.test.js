import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

// CRY-28 de bout en bout côté API, avec PostgreSQL : une personne révèle des secrets,
// part (retrait ou départ volontaire), puis l'Admin lit l'alerte et change les secrets.

describe('INTEGRATION - Alertes après un départ', () => {
  let admin; let dev; let dev2;
  const projectIds = [];

  const api = (actor) => ({
    get: (url) => request(app).get(url).set('Authorization', actor.auth),
    post: (url, body) => request(app).post(url).set('Authorization', actor.auth).send(body),
    put: (url, body) => request(app).put(url).set('Authorization', actor.auth).send(body),
    del: (url) => request(app).delete(url).set('Authorization', actor.auth),
  });

  async function setup(members) {
    const project = (await api(admin).post('/projects', { nom: `ALERT_${randomUUID()}` })).body;
    projectIds.push(project.id);
    const secrets = {};
    for (const [nom, env] of [['STRIPE_KEY', 'PROD'], ['DB_URL', 'DEV'], ['NON_VU', 'DEV']]) {
      const res = await api(admin).post(`/projects/${project.id}/secrets`, { nom, valeur: `v-${nom}`, env });
      expect(res.status).toBe(201);
      secrets[nom] = res.body.id;
    }
    for (const [actor, role] of members) {
      await prisma.membership.create({ data: { projetId: project.id, utilisateurId: actor.id, role } });
    }
    return { id: project.id, secrets };
  }

  beforeAll(async () => {
    [admin, dev, dev2] = await Promise.all(['al-admin', 'al-dev', 'al-dev2'].map(createActor));
  });

  afterAll(async () => {
    await cleanup(projectIds, [admin, dev, dev2].map((u) => u.id));
    await prisma.$disconnect();
  });

  it('retrait : l’alerte liste seulement les secrets que la personne a révélés', async () => {
    const p = await setup([[dev, 'ADMIN']]);
    expect((await api(dev).get(`/projects/${p.id}/secrets/${p.secrets.STRIPE_KEY}/reveal`)).status).toBe(200);
    expect((await api(dev).get(`/projects/${p.id}/secrets/${p.secrets.DB_URL}/reveal`)).status).toBe(200);
    expect((await api(admin).del(`/projects/${p.id}/members/${dev.id}`)).status).toBe(204);

    const res = await api(admin).get(`/projects/${p.id}/alertes`);
    expect(res.status).toBe(200);
    expect(res.body.alertes).toHaveLength(1);
    const [alerte] = res.body.alertes;
    expect(alerte.utilisateur).toEqual({ id: dev.id, nom: dev.nom, email: dev.email });
    expect(alerte.secrets.map((s) => s.nom)).toEqual(['DB_URL', 'STRIPE_KEY']);
    expect(JSON.stringify(res.body)).not.toMatch(/v-STRIPE_KEY|v-DB_URL|valeur/);
  });

  it('changer un secret le retire de l’alerte ; le supprimer aussi', async () => {
    const p = await setup([[dev, 'DEVELOPPEUR']]);
    for (const nom of ['STRIPE_KEY', 'DB_URL']) {
      expect((await api(dev).get(`/projects/${p.id}/secrets/${p.secrets[nom]}/reveal`)).status).toBe(200);
    }
    expect((await api(admin).del(`/projects/${p.id}/members/${dev.id}`)).status).toBe(204);

    expect((await api(admin).put(`/projects/${p.id}/secrets/${p.secrets.DB_URL}`, { valeur: 'nouvelle' })).status).toBe(200);
    const [alerte] = (await api(admin).get(`/projects/${p.id}/alertes`)).body.alertes;
    expect(alerte.secrets.map((s) => s.nom)).toEqual(['STRIPE_KEY']);

    expect((await api(admin).del(`/projects/${p.id}/secrets/${p.secrets.STRIPE_KEY}`)).status).toBe(204);
    expect((await api(admin).get(`/projects/${p.id}/alertes`)).body.alertes).toEqual([]);
  });

  it('départ volontaire sans révélation : aucune alerte ; avec révélation : une alerte', async () => {
    const p = await setup([[dev, 'DEVELOPPEUR'], [dev2, 'DEVELOPPEUR']]);
    expect((await api(dev).post(`/projects/${p.id}/leave`)).status).toBe(204);
    expect((await api(admin).get(`/projects/${p.id}/alertes`)).body.alertes).toEqual([]);

    await api(dev2).get(`/projects/${p.id}/secrets/${p.secrets.STRIPE_KEY}/reveal`);
    await api(dev2).post(`/projects/${p.id}/leave`);
    const { alertes } = (await api(admin).get(`/projects/${p.id}/alertes`)).body;
    expect(alertes).toHaveLength(1);
    expect(alertes[0].utilisateur.id).toBe(dev2.id);
    expect(alertes[0].secrets.map((s) => s.nom)).toEqual(['STRIPE_KEY']);
  });

  it('les alertes sont triées de la plus récente à la plus ancienne', async () => {
    const p = await setup([[dev, 'DEVELOPPEUR'], [dev2, 'DEVELOPPEUR']]);
    await api(admin).del(`/projects/${p.id}/members/${dev.id}`);
    await api(admin).del(`/projects/${p.id}/members/${dev2.id}`);
    const { alertes } = (await api(admin).get(`/projects/${p.id}/alertes`)).body;
    expect(alertes.map((a) => a.utilisateur.id)).toEqual([dev2.id, dev.id]);
    // Retrait sans révélation : alerte vide (« aucun secret à changer »).
    expect(alertes[0].secrets).toEqual([]);
  });
});
