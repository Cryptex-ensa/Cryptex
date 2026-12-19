/** Identifiant de l'utilisateur connecté, lu dans le jeton JWT ({ id }). Aucune vérification : affichage seulement. */
export function currentUserId() {
  const token = localStorage.getItem('cryptex-token')
  if (!token) return null
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    return JSON.parse(atob(payload)).id ?? null
  } catch {
    return null
  }
}
