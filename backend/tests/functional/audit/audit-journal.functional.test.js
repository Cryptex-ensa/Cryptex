import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { createActor, cleanup } from '../../helpers/audit-data.js';

// CRY-23 : chaque action (réussie ou refusée) écrit exactement UNE ligne correcte.
describe("FUNCTIONAL - Journal d'audit (US-11, RG-27 à RG-29)", () => {
  let admin; let dev; let reader; let outsider; let projectId; let devSecret; let prodSecret;
  const projectName = `AUDIT_${randomUUID()}`;
  const values = [];
  const value = () => { const v = `VALEUR_PRIVEE_${randomUUID()}`; values.push(v); return v; };
  const call = (actor, method, path, body) => {
    const req = request(app)[method](`/projects${path}`).set('Authorization', actor.auth);
    return body ? req.send(body) : req;
  };

  beforeAll(async () => {
    [admin, dev, reader, outsider] = await Promise.all(
      ['admin', 'dev', 'reader', 'outsider'].map(createActor),
    );
  });

  afterAll(async () => {
    await cleanup([projectId].filter(Boolean), [admin, dev, reader, outsider].map((u) => u.id));
    await prisma.$disconnect();
  });

  it('CREATION_PROJET / REUSSI', async () => {
    const response = await call(admin, 'post', '', { nom: projectName });
    expect(response.status).toBe(201);
    projectId = response.body.id;

    const logs = await prisma.auditLog.findMany({ where: { projetId: projectId } });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({
      type: 'CREATION_PROJET', resultat: 'REUSSI', auteurId: admin.id, cible: projectName,
    });
    expect(logs[0].dateHeure).toBeInstanceOf(Date);
  });

  /** Exécute la requête puis vérifie la seule nouvelle ligne du journal. */
  async function expectOneLine(run, status, expected) {
    const before = await prisma.auditLog.findMany({ where: { projetId: projectId }, select: { id: true } });
    const response = await run();
    expect(response.status).toBe(status);
    const added = await prisma.auditLog.findMany({
      where: { projetId: projectId, id: { notIn: before.map((l) => l.id) } },
    });
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject(expected);
    return response;
  }
  const line = (type, resultat, actor, extra = {}) => ({ type, resultat, auteurId: actor.id, ...extra });
  const secrets = () => `/${projectId}/secrets`;
  const members = () => `/${projectId}/members`;

  it('AJOUT_MEMBRE : réussite et refus', async () => {
    await expectOneLine(() => call(admin, 'post', members(), { email: dev.email, role: 'DEVELOPPEUR' }),
      201, line('AJOUT_MEMBRE', 'REUSSI', admin, { cible: dev.email }));
    await expectOneLine(() => call(admin, 'post', members(), { email: reader.email, role: 'LECTEUR' }),
      201, line('AJOUT_MEMBRE', 'REUSSI', admin, { cible: reader.email }));
    for (const actor of [dev, reader, outsider]) {
      await expectOneLine(() => call(actor, 'post', members(), { email: outsider.email, role: 'ADMIN' }),
        403, line('AJOUT_MEMBRE', 'REFUSE', actor));
    }
  });

  it('AJOUT_SECRET : réussite et refus', async () => {
    const prod = await expectOneLine(
      () => call(admin, 'post', secrets(), { nom: 'PROD_KEY', valeur: value(), env: 'PROD' }),
      201, line('AJOUT_SECRET', 'REUSSI', admin, { cible: 'PROD_KEY', environnement: 'PROD' }));
    prodSecret = prod.body.id;
    const created = await expectOneLine(
      () => call(dev, 'post', secrets(), { nom: 'DEV_KEY', valeur: value(), env: 'DEV' }),
      201, line('AJOUT_SECRET', 'REUSSI', dev, { cible: 'DEV_KEY', environnement: 'DEV' }));
    devSecret = created.body.id;

    for (const [actor, env] of [[reader, 'DEV'], [dev, 'PROD'], [outsider, 'TEST']]) {
      await expectOneLine(() => call(actor, 'post', secrets(), { nom: 'REFUSE_KEY', valeur: value(), env }),
        403, line('AJOUT_SECRET', 'REFUSE', actor, { cible: 'REFUSE_KEY', environnement: env }));
    }
  });

  it('MODIFICATION_SECRET : réussite et refus', async () => {
    await expectOneLine(() => call(dev, 'put', `${secrets()}/${devSecret}`, { valeur: value() }),
      200, line('MODIFICATION_SECRET', 'REUSSI', dev, { cible: 'DEV_KEY', environnement: 'DEV' }));
    for (const actor of [dev, reader, outsider]) {
      await expectOneLine(() => call(actor, 'put', `${secrets()}/${prodSecret}`, { valeur: value() }),
        403, line('MODIFICATION_SECRET', 'REFUSE', actor, { cible: 'PROD_KEY', environnement: 'PROD' }));
    }
  });

  it('REVELATION_SECRET : réussite et refus', async () => {
    await expectOneLine(() => call(dev, 'get', `${secrets()}/${prodSecret}/reveal`),
      200, line('REVELATION_SECRET', 'REUSSI', dev, { cible: 'PROD_KEY', environnement: 'PROD' }));
    for (const actor of [reader, outsider]) {
      await expectOneLine(() => call(actor, 'get', `${secrets()}/${prodSecret}/reveal`),
        403, line('REVELATION_SECRET', 'REFUSE', actor, { cible: 'PROD_KEY' }));
    }
  });

  it('SUPPRESSION_SECRET : refus puis réussite', async () => {
    for (const actor of [dev, reader, outsider]) {
      await expectOneLine(() => call(actor, 'delete', `${secrets()}/${prodSecret}`),
        403, line('SUPPRESSION_SECRET', 'REFUSE', actor, { cible: 'PROD_KEY', environnement: 'PROD' }));
    }
    await expectOneLine(() => call(admin, 'delete', `${secrets()}/${devSecret}`),
      204, line('SUPPRESSION_SECRET', 'REUSSI', admin, { cible: 'DEV_KEY', environnement: 'DEV' }));
  });

  it('ACCES_PROJET refusé (liste des secrets et des membres)', async () => {
    await expectOneLine(() => call(outsider, 'get', `${secrets()}?env=DEV`),
      403, line('ACCES_PROJET', 'REFUSE', outsider, { cible: 'Liste des secrets', environnement: 'DEV' }));
    await expectOneLine(() => call(outsider, 'get', members()),
      403, line('ACCES_PROJET', 'REFUSE', outsider, { cible: 'Liste des membres' }));
  });

  it('CHANGEMENT_ROLE, RETRAIT_MEMBRE, DEPART_VOLONTAIRE', async () => {
    await expectOneLine(() => call(dev, 'put', `${members()}/${reader.id}`, { role: 'ADMIN' }),
      403, line('CHANGEMENT_ROLE', 'REFUSE', dev));
    await expectOneLine(() => call(admin, 'put', `${members()}/${reader.id}`, { role: 'DEVELOPPEUR' }),
      200, line('CHANGEMENT_ROLE', 'REUSSI', admin, { cible: reader.email }));
    await expectOneLine(() => call(dev, 'delete', `${members()}/${reader.id}`),
      403, line('RETRAIT_MEMBRE', 'REFUSE', dev));
    await expectOneLine(() => call(admin, 'delete', `${members()}/${reader.id}`),
      204, line('RETRAIT_MEMBRE', 'REUSSI', admin, { cible: reader.email }));
    await expectOneLine(() => call(outsider, 'post', `/${projectId}/leave`),
      403, line('DEPART_VOLONTAIRE', 'REFUSE', outsider));
    await expectOneLine(() => call(dev, 'post', `/${projectId}/leave`),
      204, line('DEPART_VOLONTAIRE', 'REUSSI', dev, { cible: dev.email }));
  });

  it('aucune valeur de secret dans tout le journal (RG-24)', async () => {
    const journal = JSON.stringify(await prisma.auditLog.findMany({ where: { projetId: projectId } }));
    expect(values.length).toBeGreaterThan(0);
    for (const v of values) expect(journal).not.toContain(v);
  });
});