import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { env } from '../../../src/config/env.js';
import { totpCode } from '../../../src/services/totp.js';
import { testPassword, uniqueEmail } from '../../helpers/auth-test-data.js';

// Ces tests utilisent la base cryptex_test. Ils ne doivent pas être exécutés contre la base de développement.
// Chaque code n'est valable qu'une fois : on utilise les pas voisins acceptés (-30 s, maintenant, +30 s).

const STEP = 30_000;
const codeAt = (secret, base, offset) => totpCode(secret, base + offset * STEP);

/** Attend le début d'un pas de 30 s, pour que le test ne change pas de pas en cours de route. */
async function freshStep() {
  const left = STEP - (Date.now() % STEP);
  if (left < 5_000) await new Promise((resolve) => setTimeout(resolve, left + 50));
  return Date.now();
}

async function registerAndLogin() {
  const email = uniqueEmail();
  await request(app).post('/auth/register').send({ nom: '2FA User', email, motDePasse: testPassword });
  const login = await request(app).post('/auth/login').send({ email, motDePasse: testPassword });
  return { email, jeton: login.body.jeton };
}

const auth = (jeton) => ({ Authorization: `Bearer ${jeton}` });

describe('INTEGRATION - Double authentification (CRY-37)', { timeout: 15_000 }, () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: 'qa-' } } });
    await prisma.$disconnect();
  });

  it('parcours complet : activation, connexion en deux étapes, désactivation', { timeout: 15_000 }, async () => {
    const base = await freshStep();
    const { email, jeton } = await registerAndLogin();

    expect((await request(app).get('/auth/2fa/status').set(auth(jeton))).body).toEqual({ active: false });

    const setup = await request(app).post('/auth/2fa/setup').set(auth(jeton));
    expect(setup.status).toBe(200);
    expect(setup.body.cle).toMatch(/^[A-Z2-7]{32}$/);
    expect(setup.body.otpauthUrl).toContain(`secret=${setup.body.cle}`);
    const secret = setup.body.cle;

    // Le secret est chiffré en base, jamais en clair.
    const stored = await prisma.user.findUnique({ where: { email } });
    expect(stored.totpSecretChiffre).toBeTruthy();
    expect(stored.totpSecretChiffre).not.toContain(secret);
    expect(stored.deuxFacteursActive).toBe(false);

    const enable = await request(app).post('/auth/2fa/enable').set(auth(jeton))
      .send({ code: codeAt(secret, base, -1) });
    expect(enable.status).toBe(200);
    expect(enable.body).toEqual({ active: true });

    // Connexion : le mot de passe seul ne donne plus de jeton.
    const login = await request(app).post('/auth/login').send({ email, motDePasse: testPassword });
    expect(login.status).toBe(200);
    expect(login.body.jeton).toBeUndefined();
    expect(login.body.deuxFacteurs).toBe(true);

    const verify = await request(app).post('/auth/2fa/verify')
      .send({ jetonTemporaire: login.body.jetonTemporaire, code: codeAt(secret, base, 0) });
    expect(verify.status).toBe(200);
    const decoded = jwt.verify(verify.body.jeton, env.JWT_SECRET, { algorithms: ['HS256'] });
    expect(decoded.id).toBe(stored.id);

    const disable = await request(app).post('/auth/2fa/disable').set(auth(verify.body.jeton))
      .send({ code: codeAt(secret, base, 1) });
    expect(disable.status).toBe(200);
    const cleared = await prisma.user.findUnique({ where: { email } });
    expect(cleared).toMatchObject({ deuxFacteursActive: false, totpSecretChiffre: null, totpDernierPas: null });

    const loginAgain = await request(app).post('/auth/login').send({ email, motDePasse: testPassword });
    expect(loginAgain.body.jeton).toBeDefined();
  });

  it("refuse l'activation avec un code faux, sans activer", async () => {
    const { email, jeton } = await registerAndLogin();
    await request(app).post('/auth/2fa/setup').set(auth(jeton));

    const enable = await request(app).post('/auth/2fa/enable').set(auth(jeton)).send({ code: '000000' });
    expect(enable.status).toBe(400);
    expect((await prisma.user.findUnique({ where: { email } })).deuxFacteursActive).toBe(false);
  });

  it('exige la configuration avant l’activation, et refuse une seconde configuration', async () => {
    const { jeton } = await registerAndLogin();
    expect((await request(app).post('/auth/2fa/enable').set(auth(jeton)).send({ code: '123456' })).status).toBe(409);

    const { cle } = (await request(app).post('/auth/2fa/setup').set(auth(jeton))).body;
    await request(app).post('/auth/2fa/enable').set(auth(jeton)).send({ code: totpCode(cle, Date.now()) });
    expect((await request(app).post('/auth/2fa/setup').set(auth(jeton))).status).toBe(409);
  });

  it('refuse la désactivation si elle n’est pas active (409) ou avec un code faux (400)', async () => {
    const { jeton } = await registerAndLogin();
    expect((await request(app).post('/auth/2fa/disable').set(auth(jeton)).send({ code: '123456' })).status).toBe(409);

    const { cle } = (await request(app).post('/auth/2fa/setup').set(auth(jeton))).body;
    await request(app).post('/auth/2fa/enable').set(auth(jeton)).send({ code: totpCode(cle, Date.now()) });
    expect((await request(app).post('/auth/2fa/disable').set(auth(jeton)).send({ code: '000000' })).status).toBe(400);
  });

  it.each([{}, { code: '12345' }, { code: 'abcdef' }, { code: '123456', extra: true }])(
    'refuse un corps invalide %o (400)',
    async (body) => {
      const { jeton } = await registerAndLogin();
      expect((await request(app).post('/auth/2fa/enable').set(auth(jeton)).send(body)).status).toBe(400);
    },
  );

  it('les routes de configuration exigent un jeton (401)', async () => {
    for (const [method, path] of [['get', '/auth/2fa/status'], ['post', '/auth/2fa/setup'], ['post', '/auth/2fa/enable'], ['post', '/auth/2fa/disable']]) {
      expect((await request(app)[method](path).send({ code: '123456' })).status).toBe(401);
    }
  });
});
