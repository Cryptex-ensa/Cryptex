import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

export function requireAuth(request, _response, next) {
  const authorization = request.get('authorization');
  const match = typeof authorization === 'string' && authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return next(unauthorized());
  try {
    const payload = jwt.verify(match[1], env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!payload || typeof payload !== 'object' || typeof payload.id !== 'string') return next(unauthorized());
    request.auth = { userId: payload.id };
    return next();
  } catch {
    return next(unauthorized());
  }
}

function unauthorized() {
  const error = new Error('Authentification requise.');
  error.status = 401;
  return error;
}
