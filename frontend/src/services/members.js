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

/**
 * PUT /projects/:id/members/:userId — réservé aux ADMIN.
 * Réponse 200 : { utilisateurId, role } ; 409 si c'est le dernier ADMIN du projet.
 */
export function updateMemberRole(projectId, userId, role) {
  return request(`/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`, {
    method: 'PUT',
    body: JSON.stringify({ role }),
  })
}

/**
 * DELETE /projects/:id/members/:userId — réservé aux ADMIN.
 * Réponse 204 ; 409 si c'est le dernier ADMIN du projet.
 */
export function removeMember(projectId, userId) {
  return request(`/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
  })
}

/**
 * POST /projects/:id/leave — tout membre quitte lui-même le projet.
 * Réponse 204 ; 409 si l'appelant est le dernier ADMIN.
 */
export function leaveProject(projectId) {
  return request(`/projects/${encodeURIComponent(projectId)}/leave`, { method: 'POST' })
}

export function canManageMembers(role) {
  return role === 'ADMIN'
}
