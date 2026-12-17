import { useEffect, useState } from 'react'
import { fetchProjects } from '../services/projects'

export const PROJECTS_CHANGED_EVENT = 'cryptex:projects-changed'

/** À appeler après une création de projet pour rafraîchir la barre latérale. */
export function notifyProjectsChanged() {
  window.dispatchEvent(new Event(PROJECTS_CHANGED_EVENT))
}

/** Projets de l'utilisateur connecté (GET /projects). Les erreurs sont gérées par les pages. */
export function useMyProjects() {
  const [projects, setProjects] = useState([])
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const onChange = () => setVersion((v) => v + 1)
    window.addEventListener(PROJECTS_CHANGED_EVENT, onChange)
    return () => window.removeEventListener(PROJECTS_CHANGED_EVENT, onChange)
  }, [])

  useEffect(() => {
    let cancelled = false
    fetchProjects()
      .then((data) => {
        if (!cancelled && Array.isArray(data)) setProjects(data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [version])

  return projects
}
