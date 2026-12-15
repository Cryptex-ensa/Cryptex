import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function requireAuth(request, _response, next) {
  const authorization = request.get('authorization') ?? '';
  const match = authorization.match(/^Bearer\s+(\S+)$/i);

  if (!match) {
    const error = new Error('Jeton manquant, invalide ou expiré.');
    error.status = 401;
    return next(error);
  }

  try {
    const payload = jwt.verify(match[1], env.JWT_SECRET, { algorithms: ['HS256'] });

    if (!payload || typeof payload !== 'object' || typeof payload.id !== 'string') {
      const error = new Error('Jeton manquant, invalide ou expiré.');
      error.status = 401;
      return next(error);
    }

    request.auth = { userId: payload.id };
    return next();
  } catch {
    const error = new Error('Jeton manquant, invalide ou expiré.');
    error.status = 401;
    return next(error);
  }
}
