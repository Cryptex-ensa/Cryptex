import { request } from './api'

export const AUDIT_PAGE_SIZE = 50

/**
 * GET /projects/:id/audit?page=&limite= — réservé aux ADMIN du projet.
 * Réponse 200 : { actions: [{ id, type, cible, environnement, detail, resultat, dateHeure,
 *   auteur: { id, nom, email } }], total } — de la plus récente à la plus ancienne.
 */
export function fetchAudit(projectId, { page = 1, limite = AUDIT_PAGE_SIZE } = {}) {
  const query = new URLSearchParams({ page: String(page), limite: String(limite) })
  return request(`/projects/${encodeURIComponent(projectId)}/audit?${query}`)
}
