import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

describe("SECURITY - Journal d'audit", () => {
  let admin; let outsider; let projectId;
  const where = () => ({ projetId: projectId });

  beforeAll(async () => {
    admin = await createActor('sec-admin');
    outsider = await createActor('sec-outsider');
    const project = await request(app).post('/projects').set('Authorization', admin.auth)
      .send({ nom: `SEC_${randomUUID()}` });
    projectId = project.body.id;
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin.id, outsider.id]);
    await prisma.$disconnect();
  });

  it('aucune route ne modifie ni ne supprime une ligne (RG-30, BNF-06)', async () => {
    const [log] = await prisma.auditLog.findMany({ where: where() });
    for (const method of ['put', 'patch', 'delete']) {
      const response = await request(app)[method](`/projects/${projectId}/audit/${log.id}`)
        .set('Authorization', admin.auth);
      expect(response.status).toBe(404);
    }
    expect(await prisma.auditLog.findUnique({ where: { id: log.id } })).toEqual(log);
  });

  it("le client ne peut pas choisir l'auteur de la ligne", async () => {
    const before = await prisma.auditLog.count({ where: where() });
    const response = await request(app).post(`/projects/${projectId}/secrets`)
      .set('Authorization', admin.auth)
      .send({ nom: 'A', valeur: 'b', env: 'DEV', auteurId: outsider.id });
    expect(response.status).toBe(400);
    expect(await prisma.auditLog.count({ where: where() })).toBe(before);
  });

  it('un jeton invalide reçoit 401 et ne remplit pas le journal', async () => {
    const before = await prisma.auditLog.count({ where: where() });
    const response = await request(app).get(`/projects/${projectId}/secrets`)
      .set('Authorization', 'Bearer faux.jeton.signature');
    expect(response.status).toBe(401);
    expect(await prisma.auditLog.count({ where: where() })).toBe(before);
  });

  it('un contrôle d’intégrité raté est journalisé sans valeur (RG-23)', async () => {
    const valeur = `PRIVE_${randomUUID()}`;
    const created = await request(app).post(`/projects/${projectId}/secrets`)
      .set('Authorization', admin.auth).send({ nom: 'ALTERE', valeur, env: 'DEV' });
    await prisma.secret.update({
      where: { id: created.body.id },
      data: { tag: Buffer.alloc(16).toString('base64') },
    });
    const response = await request(app)
      .get(`/projects/${projectId}/secrets/${created.body.id}/reveal`)
      .set('Authorization', admin.auth);
    expect(response.status).toBe(500);
    expect(response.text).not.toContain(valeur);
    const log = await prisma.auditLog.findFirst({
      where: { ...where(), type: 'REVELATION_SECRET', resultat: 'REFUSE' },
    });
    expect(log).not.toBeNull();
    expect(JSON.stringify(log)).not.toContain(valeur);
  });

  it('journalise un refus même avec un e-mail de plus de 255 caractères', async () => {
    const domain = Array(4).fill('b'.repeat(60)).join('.');
    const email = `${'a'.repeat(64)}@${domain}.com`;
    const response = await request(app).post(`/projects/${projectId}/members`)
      .set('Authorization', outsider.auth).send({ email, role: 'ADMIN' });
    expect(response.status).toBe(403);
    expect(await prisma.auditLog.count({ where: { ...where(), cible: email, resultat: 'REFUSE' } })).toBe(1);
  });
});