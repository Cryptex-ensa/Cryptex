import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

// Un code à 6 chiffres se devine en 1 000 000 d'essais : on limite fortement les erreurs.
// Le compteur est propre à chaque compte (utilisateur connecté, ou celui du jeton temporaire),
// pour qu'un attaquant ne puisse pas essayer davantage en changeant d'adresse IP.
export const twoFactorRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_request, response) => response.statusCode < 400,
  keyGenerator: (request) => {
    const userId = request.auth?.userId ?? request.twoFactorUserId;
    return userId ? `user:${userId}` : ipKeyGenerator(request.ip);
  },
  handler: (_request, response) => response.status(429).json({
    error: {
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Trop de codes incorrects, réessayez dans quelques minutes.',
    },
  }),
});
