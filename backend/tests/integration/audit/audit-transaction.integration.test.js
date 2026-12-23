import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

// Atomicité : si l'écriture du journal échoue, l'action doit être annulée.
// Aucun mock : un trigger PostgreSQL fait réellement échouer l'INSERT, pour ce projet seulement.
describe("INTEGRATION - Action et journal dans la même transaction", () => {
  let admin; let other; let projectId; let secretId;
  const suffix = randomUUID().replaceAll('-', '');
  const base = () => `/projects/${projectId}`;

  beforeAll(async () => {
    admin = await createActor('tx-admin');
    other = await createActor('tx-other');
    const project = await request(app).post('/projects').set('Authorization', admin.auth)
      .send({ nom: `TX_${suffix}` });
    projectId = project.body.id;
    const secret = await request(app).post(`${base()}/secrets`).set('Authorization', admin.auth)
      .send({ nom: 'EXISTANT', valeur: 'valeur-initiale', env: 'DEV' });
    secretId = secret.body.id;

    await prisma.$executeRawUnsafe(`CREATE FUNCTION audit_fail_${suffix}() RETURNS trigger
      LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'journal indisponible (test)'; END $$`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER audit_fail_${suffix} BEFORE INSERT ON "actions_journal"
      FOR EACH ROW WHEN (NEW."projetId" = '${projectId}'::uuid)
      EXECUTE FUNCTION audit_fail_${suffix}()`);
  });

  afterAll(async () => {
    await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS audit_fail_${suffix} ON "actions_journal"`);
    await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS audit_fail_${suffix}()`);
    await cleanup([projectId].filter(Boolean), [admin.id, other.id]);
    await prisma.$disconnect();
  });

  it("annule l'ajout d'un secret", async () => {
    const response = await request(app).post(`${base()}/secrets`).set('Authorization', admin.auth)
      .send({ nom: 'NOUVEAU', valeur: 'x', env: 'DEV' });
    expect(response.status).toBe(500);
    expect(await prisma.secret.count({ where: { projetId: projectId, nom: 'NOUVEAU' } })).toBe(0);
  });

  it("annule la modification d'un secret", async () => {
    const before = await prisma.secret.findUnique({ where: { id: secretId } });
    const response = await request(app).put(`${base()}/secrets/${secretId}`)
      .set('Authorization', admin.auth).send({ valeur: 'autre' });
    expect(response.status).toBe(500);
    expect(await prisma.secret.findUnique({ where: { id: secretId } })).toEqual(before);
  });

  it("annule la suppression d'un secret", async () => {
    const response = await request(app).delete(`${base()}/secrets/${secretId}`)
      .set('Authorization', admin.auth);
    expect(response.status).toBe(500);
    expect(await prisma.secret.count({ where: { id: secretId } })).toBe(1);
  });

  it("annule l'ajout d'un membre", async () => {
    const response = await request(app).post(`${base()}/members`).set('Authorization', admin.auth)
      .send({ email: other.email, role: 'LECTEUR' });
    expect(response.status).toBe(500);
    expect(await prisma.membership.count({ where: { projetId: projectId } })).toBe(1);
  });
});