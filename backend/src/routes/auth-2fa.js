import { Router } from 'express';
import { z } from 'zod';
import jwt from 'jsonwebtoken';
import { prisma } from '../services/prisma.js';
import { env } from '../config/env.js';
import { requireAuth } from '../middlewares/require-auth.js';
import { twoFactorRateLimit } from '../middlewares/two-factor-rate-limit.js';
import { encryptSecret, decryptSecret } from '../services/encryption.js';
import { generateTotpSecret, otpauthUrl, verifyTotp } from '../services/totp.js';

// CRY-37 : double authentification par code TOTP (application d'authentification).

const codeSchema = z.strictObject({ code: z.string().regex(/^\d{6}$/) });
const verifySchema = z.strictObject({
  jetonTemporaire: z.string().min(1).max(2048),
  code: z.string().regex(/^\d{6}$/),
});

const TOTP_SELECT = {
  email: true,
  deuxFacteursActive: true,
  totpSecretChiffre: true,
  totpIv: true,
  totpTag: true,
  totpDernierPas: true,
};

const CLEARED_TOTP = {
  deuxFacteursActive: false,
  totpSecretChiffre: null,
  totpIv: null,
  totpTag: null,
  totpDernierPas: null,
};

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function storedSecret(user) {
  return decryptSecret({ valeurChiffree: user.totpSecretChiffre, iv: user.totpIv, tag: user.totpTag });
}

/**
 * Vérifie le code puis enregistre son pas de temps, de façon atomique :
 * deux requêtes simultanées avec le même code ne peuvent pas réussir toutes les deux.
 */
async function consumeCode(userId, user, code, extraData = {}) {
  const step = verifyTotp(storedSecret(user), code, { lastStep: user.totpDernierPas });
  if (step === null) return false;
  const { count } = await prisma.user.updateMany({
    where: {
      id: userId,
      OR: [{ totpDernierPas: null }, { totpDernierPas: { lt: step } }],
    },
    data: { totpDernierPas: step, ...extraData },
  });
  return count === 1;
}

/** Jeton de courte durée délivré après le mot de passe, échangé contre le vrai jeton après le code. */
export function signTwoFactorChallenge(userId) {
  // Pas de champ « id » : requireAuth refuse donc ce jeton pour toutes les autres routes.
  return jwt.sign({ sub: userId, deuxFacteurs: true }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '5m' });
}

export const twoFactorRouter = Router();

twoFactorRouter.get('/status', requireAuth, async (request, response, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: request.auth.userId },
      select: { deuxFacteursActive: true },
    });
    if (!user) return next(httpError(401, 'Jeton manquant, invalide ou expiré.'));
    return response.status(200).json({ active: user.deuxFacteursActive });
  } catch (error) {
    return next(error);
  }
});

twoFactorRouter.post('/setup', requireAuth, async (request, response, next) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: request.auth.userId }, select: TOTP_SELECT });
    if (!user) return next(httpError(401, 'Jeton manquant, invalide ou expiré.'));
    if (user.deuxFacteursActive) return next(httpError(409, 'La double authentification est déjà activée.'));

    const secret = generateTotpSecret();
    const encrypted = encryptSecret(secret);
    await prisma.user.update({
      where: { id: request.auth.userId },
      data: {
        totpSecretChiffre: encrypted.valeurChiffree,
        totpIv: encrypted.iv,
        totpTag: encrypted.tag,
        totpDernierPas: null,
        deuxFacteursActive: false,
      },
    });

    // La clé n'est montrée qu'ici, le temps de l'enregistrer dans l'application.
    return response.status(200).json({ cle: secret, otpauthUrl: otpauthUrl(user.email, secret) });
  } catch (error) {
    return next(error);
  }
});

twoFactorRouter.post('/enable', requireAuth, twoFactorRateLimit, async (request, response, next) => {
  const body = codeSchema.safeParse(request.body);
  if (!body.success) return next(httpError(400, 'Le code doit contenir 6 chiffres.'));

  try {
    const user = await prisma.user.findUnique({ where: { id: request.auth.userId }, select: TOTP_SELECT });
    if (!user) return next(httpError(401, 'Jeton manquant, invalide ou expiré.'));
    if (user.deuxFacteursActive) return next(httpError(409, 'La double authentification est déjà activée.'));
    if (!user.totpSecretChiffre) return next(httpError(409, 'Lancez d’abord la configuration.'));

    const ok = await consumeCode(request.auth.userId, user, body.data.code, { deuxFacteursActive: true });
    if (!ok) return next(httpError(400, 'Code incorrect ou expiré.'));
    return response.status(200).json({ active: true });
  } catch (error) {
    return next(error);
  }
});

twoFactorRouter.post('/disable', requireAuth, twoFactorRateLimit, async (request, response, next) => {
  const body = codeSchema.safeParse(request.body);
  if (!body.success) return next(httpError(400, 'Le code doit contenir 6 chiffres.'));

  try {
    const user = await prisma.user.findUnique({ where: { id: request.auth.userId }, select: TOTP_SELECT });
    if (!user) return next(httpError(401, 'Jeton manquant, invalide ou expiré.'));
    if (!user.deuxFacteursActive) return next(httpError(409, 'La double authentification n’est pas activée.'));

    const ok = await consumeCode(request.auth.userId, user, body.data.code);
    if (!ok) return next(httpError(400, 'Code incorrect ou expiré.'));
    await prisma.user.update({ where: { id: request.auth.userId }, data: CLEARED_TOTP });
    return response.status(200).json({ active: false });
  } catch (error) {
    return next(error);
  }
});

/** Valide le jeton temporaire avant de compter les essais : le compteur est alors celui du compte. */
function readChallenge(request, _response, next) {
  const body = verifySchema.safeParse(request.body);
  if (!body.success) return next(httpError(400, 'Le code doit contenir 6 chiffres.'));
  try {
    const payload = jwt.verify(body.data.jetonTemporaire, env.JWT_SECRET, { algorithms: ['HS256'] });
    if (payload?.deuxFacteurs !== true || typeof payload.sub !== 'string') throw new Error('mauvais jeton');
    request.twoFactorUserId = payload.sub;
    request.twoFactorCode = body.data.code;
    return next();
  } catch {
    return next(httpError(401, 'Session de connexion expirée, reconnectez-vous.'));
  }
}

twoFactorRouter.post('/verify', readChallenge, twoFactorRateLimit, async (request, response, next) => {
  const userId = request.twoFactorUserId;
  try {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: TOTP_SELECT });
    if (!user?.deuxFacteursActive) return next(httpError(401, 'Session de connexion expirée, reconnectez-vous.'));

    const ok = await consumeCode(userId, user, request.twoFactorCode);
    if (!ok) return next(httpError(401, 'Code incorrect ou expiré.'));

    const jeton = jwt.sign({ id: userId }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: '1h' });
    return response.status(200).json({ jeton });
  } catch (error) {
    return next(error);
  }
});
