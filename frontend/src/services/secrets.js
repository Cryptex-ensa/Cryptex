import { request } from './api'

export const ENVIRONMENTS = ['DEV', 'TEST', 'PROD']

/** Durée d'affichage d'une valeur révélée avant qu'elle soit masquée automatiquement. */
export const REVEAL_DURATION_MS = 30_000

/**
 * GET /projects/:id/secrets
 * Réponse : { role, secrets: [{ id, nom, modifieLe? }] } — jamais la valeur.
 * recents : seulement les secrets modifiés ces 7 derniers jours (?recents=true).
 */
export function fetchSecrets(projectId, { env, q, recents = false } = {}) {
  const params = new URLSearchParams()
  if (env) params.set('env', env)
  if (q && q.trim()) params.set('q', q.trim())
  if (recents) params.set('recents', 'true')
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

const secretPath = (projectId, secretId) =>
  `/projects/${encodeURIComponent(projectId)}/secrets/${encodeURIComponent(secretId)}`

/**
 * GET /projects/:id/secrets/:secretId/reveal
 * Réponse 200 : { id, nom, env, valeur } — valeur déchiffrée.
 */
export function revealSecret(projectId, secretId) {
  return request(`${secretPath(projectId, secretId)}/reveal`)
}

/**
 * PUT /projects/:id/secrets/:secretId — seule la valeur est modifiable.
 * Réponse 200 : { id, nom, env, modifieLe }
 */
export function updateSecret(projectId, secretId, valeur) {
  return request(secretPath(projectId, secretId), {
    method: 'PUT',
    body: JSON.stringify({ valeur }),
  })
}

/** DELETE /projects/:id/secrets/:secretId — réponse 204 sans contenu. */
export function deleteSecret(projectId, secretId) {
  return request(secretPath(projectId, secretId), { method: 'DELETE' })
}

/** Règles du backend : ADMIN partout, DEVELOPPEUR hors PROD, LECTEUR jamais. */
export function canAddSecret(role, env) {
  if (role === 'ADMIN') return true
  if (role === 'DEVELOPPEUR') return env !== 'PROD'
  return false
}

/** Modifier / supprimer : mêmes règles que l'ajout. */
export const canEditSecret = canAddSecret

/** Révéler : ADMIN et DEVELOPPEUR, dans tous les environnements. LECTEUR jamais. */
export function canRevealSecret(role) {
  return role === 'ADMIN' || role === 'DEVELOPPEUR'
}
