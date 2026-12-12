import { env } from '../config/env.js';

export function errorHandler(error, _request, response, _next) {
  if (response.headersSent) return;

  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
    ? error.status
    : 500;
  const message = status >= 500 && env.NODE_ENV === 'production'
    ? 'Une erreur interne est survenue.'
    : (error.message || 'Une erreur interne est survenue.');

  if (status >= 500) console.error(`Erreur interne de l'API (${error?.name || 'Error'}).`);
  response.status(status).json({ error: { code: status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR', message } });
}
