import { request } from './api'

export const ENVIRONMENTS = ['DEV', 'TEST', 'PROD']

/**
 * GET /projects/:id/secrets
 * Réponse : { role, secrets: [{ id, nom, modifieLe? }] } — jamais la valeur.
 */
export function fetchSecrets(projectId, { env, q } = {}) {
  const params = new URLSearchParams()
  if (env) params.set('env', env)
  if (q && q.trim()) params.set('q', q.trim())
  const query = params.toString()
  return request(`/projects/${encodeURIComponent(projectId)}/secrets${query ? `?${query}` : ''}`)
}

/**
 * POST /projects/:id/secrets
 * Réponse 201 : { id, nom, env }
 */
export function createSecret(projectId, { nom, valeur, env }) {
  return request(`/projects/${encodeURIComponent(projectId)}/secrets`, {
    method: 'POST',
    body: JSON.stringify({ nom, valeur, env }),
  })
}

/** Règles du backend : ADMIN partout, DEVELOPPEUR hors PROD, LECTEUR jamais. */
export function canAddSecret(role, env) {
  if (role === 'ADMIN') return true
  if (role === 'DEVELOPPEUR') return env !== 'PROD'
  return false
}
