import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

export const loginRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (_request, response) => response.statusCode !== 401,
  handler: (_request, response) => response.status(429).json({
    error: {
      code: 'TOO_MANY_ATTEMPTS',
      message: 'Trop de tentatives, réessayez dans quelques minutes.',
    },
  }),
});

export function resetLoginAttempts(request) {
  loginRateLimit.resetKey(ipKeyGenerator(request.ip));
}
