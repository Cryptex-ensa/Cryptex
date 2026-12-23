
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,

  // Utiliser la même clé IP pour compter et réinitialiser.
  keyGenerator: (request) => ipKeyGenerator(request.ip),

  standardHeaders: 'draft-8',
  legacyHeaders: false,

  // Les connexions réussies ne comptent pas comme des échecs.
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_request, response) => response.statusCode !== 401,

  handler: (_request, response) => response.status(429).json({
    error: {
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Trop de tentatives, réessayez dans quelques minutes.',
    },
  }),
});

// Réinitialise le compteur pour l'adresse IP concernée.
export function resetLoginAttempts(request) {
  const key = ipKeyGenerator(request.ip);
  loginRateLimit.resetKey(key);
}


export function resetLoginAttempts(request) {
  loginRateLimit.resetKey(ipKeyGenerator(request.ip));
}
