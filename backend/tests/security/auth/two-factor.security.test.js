import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app } from '../../../src/app.js';
import { prisma } from '../../../src/services/prisma.js';
import { env } from '../../../src/config/env.js';
import { totpCode } from '../../../src/services/totp.js';
import { testPassword, uniqueEmail } from '../../helpers/auth-test-data.js';

// Ces tests utilisent la base cryptex_test.

/** Attend le début d'un pas de 30 s, pour que le test ne change pas de pas en cours de route. */
async function freshStep() {
  const left = 30_000 - (Date.now() % 30_000);
  if (left < 5_000) await new Promise((resolve) => setTimeout(resolve, left + 50));
}

async function userWithTwoFactor() {
  await freshStep();
  const email = uniqueEmail();
  await request(app).post('/auth/register').send({ nom: '2FA Security', email, motDePasse: testPassword });
  const { jeton } = (await request(app).post('/auth/login').send({ email, motDePasse: testPassword })).body;
  const { cle } = (await request(app).post('/auth/2fa/setup').set({ Authorization: `Bearer ${jeton}` })).body;
  // Code de l'avant-dernier pas : le pas courant reste libre pour le test.
  await request(app).post('/auth/2fa/enable').set({ Authorization: `Bearer ${jeton}` })
    .send({ code: totpCode(cle, Date.now() - 30_000) });
  const login = (await request(app).post('/auth/login').send({ email, motDePasse: testPassword })).body;
  return { email, secret: cle, jetonTemporaire: login.jetonTemporaire };
}

describe('SECURITE - Double authentification (CRY-37)', { timeout: 15_000 }, () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: 'qa-' } } });
    await prisma.$disconnect();
  });

  it('le jeton temporaire ne donne accès à aucune route protégée', async () => {
    const { jetonTemporaire } = await userWithTwoFactor();
    const headers = { Authorization: `Bearer ${jetonTemporaire}` };
    expect((await request(app).get('/projects').set(headers)).status).toBe(401);
    expect((await request(app).get('/auth/2fa/status').set(headers)).status).toBe(401);
    expect((await request(app).post('/projects').set(headers).send({ nom: 'Pirate' })).status).toBe(401);
  });

  it('un vrai jeton de session ne remplace pas le jeton temporaire', async () => {
    const { email, secret } = await userWithTwoFactor();
    const user = await prisma.user.findUnique({ where: { email } });
    const sessionToken = jwt.sign({ id: user.id }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    const res = await request(app).post('/auth/2fa/verify')
      .send({ jetonTemporaire: sessionToken, code: totpCode(secret, Date.now()) });
    expect(res.status).toBe(401);
  });

  it('refuse un jeton temporaire expiré ou signé avec une autre clé', async () => {
    const { email, secret } = await userWithTwoFactor();
    const user = await prisma.user.findUnique({ where: { email } });
    const expired = jwt.sign({ sub: user.id, deuxFacteurs: true }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: -10 });
    const forged = jwt.sign({ sub: user.id, deuxFacteurs: true }, 'une-autre-cle-secrete-de-32-caracteres!!', { algorithm: 'HS256' });
    for (const jetonTemporaire of [expired, forged]) {
      const res = await request(app).post('/auth/2fa/verify').send({ jetonTemporaire, code: totpCode(secret, Date.now()) });
      expect(res.status).toBe(401);
    }
  });

  it('un code ne sert qu’une seule fois (anti-rejeu)', async () => {
    const { secret, jetonTemporaire } = await userWithTwoFactor();
    const code = totpCode(secret, Date.now());
    expect((await request(app).post('/auth/2fa/verify').send({ jetonTemporaire, code })).status).toBe(200);
    expect((await request(app).post('/auth/2fa/verify').send({ jetonTemporaire, code })).status).toBe(401);
  });

  it('ne renvoie jamais la clé secrète en dehors de la configuration', async () => {
    const { secret, jetonTemporaire } = await userWithTwoFactor();
    const verify = await request(app).post('/auth/2fa/verify').send({ jetonTemporaire, code: totpCode(secret, Date.now()) });
    const status = await request(app).get('/auth/2fa/status').set({ Authorization: `Bearer ${verify.body.jeton}` });
    expect(JSON.stringify(verify.body) + JSON.stringify(status.body)).not.toContain(secret);
  });

  it('bloque après 5 codes faux (429)', async () => {
    const { jetonTemporaire } = await userWithTwoFactor();
    const statuses = [];
    for (let i = 0; i < 6; i += 1) {
      statuses.push((await request(app).post('/auth/2fa/verify').send({ jetonTemporaire, code: '000000' })).status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});
