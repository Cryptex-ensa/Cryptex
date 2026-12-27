import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { fetchAlerts } from '../services/alerts'

function WarningIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5" aria-hidden="true">
      <path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01" />
    </svg>
  )
}

/**
 * Alertes « secrets à changer » après le départ d'un membre (CRY-28), sur la page du projet.
 * Visible seulement par un ADMIN. Un secret disparaît de l'alerte dès qu'il est modifié
 * ou supprimé (refreshKey change alors) ; l'alerte disparaît quand il n'en reste plus.
 */
export default function AlertesDepart({ projectId, role, refreshKey, onUnauthorized }) {
  const { t, i18n } = useTranslation()
  const [alertes, setAlertes] = useState([])
  const isAdmin = role === 'ADMIN'

  useEffect(() => {
    if (!isAdmin) return undefined
    let cancelled = false
    fetchAlerts(projectId)
      .then((data) => {
        if (!cancelled) setAlertes(Array.isArray(data?.alertes) ? data.alertes : [])
      })
      .catch((err) => {
        if (cancelled) return
        if (err.status === 401) onUnauthorized?.()
        else setAlertes([]) // 403 (rôle changé entre-temps) ou erreur : on n'affiche rien
      })
    return () => {
      cancelled = true
    }
  }, [projectId, isAdmin, refreshKey, onUnauthorized])

  if (!isAdmin || alertes.length === 0) return null

  const aChanger = alertes.filter((a) => a.secrets.length > 0)
  const vides = alertes.filter((a) => a.secrets.length === 0)
  const formatDate = (iso) =>
    new Date(iso).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' })

  return (
    <section aria-label={t('alerts.label')} className="mb-6 flex flex-col gap-3">
      {aChanger.map((a) => (
        <div key={a.id} role="alert" className="flex gap-3 px-4 py-3.5 rounded-box border border-warning/40 bg-warning/10">
          <span className="text-warning"><WarningIcon /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              {t('alerts.title', { count: a.secrets.length, nom: a.utilisateur?.nom ?? '—' })}
            </p>
            <p className="text-xs text-base-content/60 mt-0.5">
              {t('alerts.text', { email: a.utilisateur?.email ?? '', date: formatDate(a.dateCreation) })}
            </p>
            <ul aria-label={t('alerts.secretsLabel', { nom: a.utilisateur?.nom ?? '' })} className="flex flex-wrap gap-2 mt-2.5">
              {a.secrets.map((s) => (
                <li key={s.id}>
                  <Link
                    to={`/projets/${projectId}${s.env === 'DEV' ? '' : `?env=${s.env}`}`}
                    title={t('alerts.goTo', { nom: s.nom, env: s.env })}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-base-100 border border-base-300 text-xs hover:border-warning transition-colors"
                  >
                    <span className="font-mono">{s.nom}</span>
                    <span className="text-[10px] font-bold text-base-content/50">{s.env}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ))}
      {vides.map((a) => (
        <p key={a.id} role="status" className="px-4 py-2.5 rounded-field bg-base-200 text-xs text-base-content/70">
          {t('alerts.none', { nom: a.utilisateur?.nom ?? '—', date: formatDate(a.dateCreation) })}
        </p>
      ))}
    </section>
  )
}
