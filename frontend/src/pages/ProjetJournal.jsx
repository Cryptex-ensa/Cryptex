import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import AppLayout from '../components/AppLayout'
import { initials } from '../utils/initials'
import { fetchProjects } from '../services/projects'
import { AUDIT_PAGE_SIZE, fetchAudit } from '../services/audit'
import { useAuth } from '../hooks/useAuth'

function Breadcrumb({ projectId, projectName }) {
  const { t } = useTranslation()
  return (
    <nav aria-label={t('audit.breadcrumb')} className="flex items-center gap-2 text-sm mb-6">
      <Link
        to={`/projets/${projectId}`}
        aria-label={t('audit.back')}
        className="p-1 -ml-1 text-base-content/60 hover:text-base-content transition-colors"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M15 18l-6-6 6-6" />
        </svg>
      </Link>
      <ol className="flex items-center gap-1.5 min-w-0">
        <li>
          <Link to="/projets" className="text-base-content/60 hover:text-base-content transition-colors">
            {t('members.crumbProjects')}
          </Link>
        </li>
        <li aria-hidden="true" className="text-base-content/40">/</li>
        <li className="min-w-0">
          <Link to={`/projets/${projectId}`} className="font-semibold truncate hover:text-primary transition-colors">
            {projectName ?? '…'}
          </Link>
        </li>
        <li aria-hidden="true" className="text-base-content/40">/</li>
        <li aria-current="page" className="text-base-content/60">
          {t('audit.link')}
        </li>
      </ol>
    </nav>
  )
}

function ResultBadge({ resultat }) {
  const { t } = useTranslation()
  const ok = resultat === 'REUSSI'
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
        ok ? 'bg-success/10 text-success' : 'bg-error/10 text-error'
      }`}
    >
      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${ok ? 'bg-success' : 'bg-error'}`} />
      {t(`audit.results.${resultat}`, resultat)}
    </span>
  )
}

/** Numéro de page lu dans l'adresse (?page=2) : un lien ou un rechargement garde la page. */
function pageFromParams(params) {
  const n = Number.parseInt(params.get('page') ?? '1', 10)
  return Number.isInteger(n) && n >= 1 ? n : 1
}

export default function ProjetJournal() {
  const { id } = useParams()
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const page = pageFromParams(searchParams)

  const [project, setProject] = useState(null)
  const [actions, setActions] = useState([])
  const [total, setTotal] = useState(0)
  const [loadedPage, setLoadedPage] = useState(null) // page réellement affichée
  const [status, setStatus] = useState('loading')

  const handleUnauthorized = useCallback(() => {
    logout()
    navigate('/connexion')
  }, [logout, navigate])

  useEffect(() => {
    let cancelled = false
    fetchProjects()
      .then((list) => {
        if (!cancelled) setProject(list.find((p) => p.id === id) ?? null)
      })
      .catch((err) => {
        if (!cancelled && err.status === 401) handleUnauthorized()
      })
    return () => {
      cancelled = true
    }
  }, [id, handleUnauthorized])

  useEffect(() => {
    let cancelled = false
    fetchAudit(id, { page })
      .then((data) => {
        if (cancelled) return
        setActions(Array.isArray(data?.actions) ? data.actions : [])
        setTotal(Number(data?.total) || 0)
        setLoadedPage(page)
        setStatus('ready')
      })
      .catch((err) => {
        if (cancelled) return
        if (err.status === 401) handleUnauthorized()
        else if (err.status === 403 || err.status === 400) setStatus('forbidden')
        else setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [id, page, handleUnauthorized])

  const pageCount = Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE))
  const goTo = (p) => setSearchParams(p > 1 ? { page: String(p) } : {})

  const formatDate = (iso) =>
    new Date(iso).toLocaleString(i18n.language, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })

  if (status === 'forbidden') {
    return (
      <AppLayout>
        <div className="max-w-5xl mx-auto">
          <Breadcrumb projectId={id} projectName={project?.nom} />
          <div className="border border-base-300 rounded-box p-10 text-center bg-base-100">
            <p className="font-semibold mb-1">{t('audit.forbiddenTitle')}</p>
            <p className="text-sm text-base-content/60">{t('audit.forbiddenText')}</p>
          </div>
        </div>
      </AppLayout>
    )
  }

  const ready = status === 'ready' && loadedPage === page
  const first = (page - 1) * AUDIT_PAGE_SIZE + 1
  const last = Math.min(page * AUDIT_PAGE_SIZE, total)

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto">
        <Breadcrumb projectId={id} projectName={project?.nom} />

        <div className="mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold">{t('audit.title')}</h1>
          <p className="text-sm text-base-content/60 mt-1">
            {ready ? t('audit.count', { count: total }) : '…'}
          </p>
          <p className="text-xs text-base-content/50 mt-2">{t('audit.subtitle')}</p>
        </div>

        <div className="bg-base-100 border border-base-300 rounded-box overflow-x-auto">
          {status === 'error' && <p className="px-5 py-8 text-sm text-error">{t('audit.errorLoad')}</p>}
          {status !== 'error' && !ready && (
            <p className="px-5 py-8 text-sm text-base-content/60">{t('audit.loading')}</p>
          )}
          {ready && actions.length === 0 && (
            <p className="px-5 py-10 text-sm text-center text-base-content/60">{t('audit.empty')}</p>
          )}
          {ready && actions.length > 0 && (
            <table aria-label={t('audit.listLabel')} className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] font-bold tracking-wider uppercase text-base-content/50 border-b border-base-300">
                  <th scope="col" className="px-5 py-3 font-bold">{t('audit.colDate')}</th>
                  <th scope="col" className="px-5 py-3 font-bold">{t('audit.colAuthor')}</th>
                  <th scope="col" className="px-5 py-3 font-bold">{t('audit.colAction')}</th>
                  <th scope="col" className="px-5 py-3 font-bold">{t('audit.colTarget')}</th>
                  <th scope="col" className="px-5 py-3 font-bold">{t('audit.colEnv')}</th>
                  <th scope="col" className="px-5 py-3 font-bold">{t('audit.colResult')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-base-300">
                {actions.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3 whitespace-nowrap text-base-content/70">
                      <time dateTime={a.dateHeure}>{formatDate(a.dateHeure)}</time>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          aria-hidden="true"
                          className="w-7 h-7 shrink-0 rounded-full grid place-items-center text-[10px] font-bold bg-base-200"
                        >
                          {initials(a.auteur?.nom ?? '?')}
                        </span>
                        <div className="min-w-0">
                          <p className="font-medium truncate">{a.auteur?.nom ?? '—'}</p>
                          <p className="text-xs text-base-content/50 truncate">{a.auteur?.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 whitespace-nowrap">{t(`audit.types.${a.type}`, a.type)}</td>
                    <td className="px-5 py-3 max-w-xs">
                      <span className="font-mono text-xs break-all">{a.cible}</span>
                      {a.detail && <p className="text-xs text-base-content/50 mt-0.5">{a.detail}</p>}
                    </td>
                    <td className="px-5 py-3">
                      {a.environnement ? (
                        <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-base-200">{a.environnement}</span>
                      ) : (
                        <span className="text-base-content/40">—</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      <ResultBadge resultat={a.resultat} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {ready && total > AUDIT_PAGE_SIZE && (
          <nav aria-label={t('audit.pagination')} className="flex items-center justify-between gap-4 mt-4 text-sm">
            <p className="text-base-content/60">{t('audit.range', { first, last, total })}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => goTo(page - 1)}
                disabled={page <= 1}
                className="btn btn-ghost btn-sm border border-base-300"
              >
                {t('audit.previous')}
              </button>
              <span className="text-base-content/60">{t('audit.pageOf', { page, count: pageCount })}</span>
              <button
                type="button"
                onClick={() => goTo(page + 1)}
                disabled={page >= pageCount}
                className="btn btn-ghost btn-sm border border-base-300"
              >
                {t('audit.next')}
              </button>
            </div>
          </nav>
        )}
      </div>
    </AppLayout>
  )
}
