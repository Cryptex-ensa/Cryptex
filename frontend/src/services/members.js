import { request } from './api'

export const ROLES = ['ADMIN', 'DEVELOPPEUR', 'LECTEUR']

/**
 * GET /projects/:id/members
 * Réponse : { role, members: [{ id, nom, email, role }] } — role = rôle de l'appelant.
 */
export function fetchMembers(projectId) {
  return request(`/projects/${encodeURIComponent(projectId)}/members`)
}

/**
 * POST /projects/:id/members — réservé aux ADMIN.
 * Réponse 201 : { id, nom, email, role }
 */
export function addMember(projectId, { email, role }) {
  return request(`/projects/${encodeURIComponent(projectId)}/members`, {
    method: 'POST',
    body: JSON.stringify({ email, role }),
  })
}

export function canManageMembers(role) {
  return role === 'ADMIN'
}
