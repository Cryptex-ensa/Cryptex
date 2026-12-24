import { request } from './api'

/**
 * GET /projects/:id/alertes — réservé aux ADMIN du projet (CRY-28).
 * Réponse 200 : { alertes: [{ id, dateCreation, utilisateur: { id, nom, email },
 *   secrets: [{ id, nom, env }] }] } — seulement les secrets encore à changer, jamais leur valeur.
 */
export function fetchAlerts(projectId) {
  return request(`/projects/${encodeURIComponent(projectId)}/alertes`)
}
