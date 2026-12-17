import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import AppLayout from '../components/AppLayout'
import RoleBadge from '../components/RoleBadge'
import AjouterSecretModal from '../components/AjouterSecretModal'
import { fetchProjects } from '../services/projects'
import { ENVIRONMENTS, canAddSecret, fetchSecrets } from '../services/secrets'
import { useAuth } from '../hooks/useAuth'

const SEARCH_DELAY_MS = 300

function useDebounced(value, delay) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function KeyIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-base-content/40">
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M10.7 12.3L21 2M16 7l3 3M19 4l2 2" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 018 0v4" />
    </svg>
  )
}

function BackLink() {
  const { t } = useTranslation()
  return (
    <Link
      to="/projets"
      className="inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-base-content transition-colors mb-4"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M19 12H5M12 19l-7-7 7-7" />
      </svg>
      {t('secrets.back')}
    </Link>
  )
}

function SecretRow({ secret }) {
  const { t, i18n } = useTranslation()
  const date = secret.modifieLe
    ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(secret.modifieLe)
      )
    : null

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <KeyIcon />
        <span className="font-mono text-sm font-semibold truncate" title={secret.nom}>
          {secret.nom}
        </span>
        {date && (
          <span
            className="px-2 py-0.5 rounded-field bg-warning/15 text-warning text-[10px] font-bold tracking-wider whitespace-nowrap"
            title={date}
          >
            {t('secrets.recentlyModified')}
          </span>
        )}
      </div>
      <span className="inline-flex items-center gap-1.5 text-xs text-base-content/50">
        <LockIcon />
        {t('secrets.encryptedValue')}
      </span>
    </li>
  )
}

export default function ProjetDetail() {
  const { id } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const envParam = searchParams.get('env')
  const env = ENVIRONMENTS.includes(envParam) ? envParam : 'DEV'

  const [project, setProject] = useState(null)
  const [role, setRole] = useState(null)
  const [secrets, setSecrets] = useState([])
  const [status, setStatus] = useState('loading')
  const [search, setSearch] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const debouncedSearch = useDebounced(search, SEARCH_DELAY_MS)

  const handleUnauthorized = useCallback(() => {
    logout()
    navigate('/connexion')
  }, [logout, navigate])

  // Nom et rôle du projet : il n'existe pas de route « détail d'un projet »,
  // on le retrouve donc dans la liste renvoyée par GET /projects.
  useEffect(() => {
    let cancelled = false
    fetchProjects()
      .then((list) => {
        if (cancelled) return
        const found = list.find((p) => p.id === id)
        if (found) {
          setProject(found)
          setRole((current) => current ?? found.role)
        } else {
          setStatus('forbidden')
        }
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
    fetchSecrets(id, { env, q: debouncedSearch })
      .then((data) => {
        if (cancelled) return
        setSecrets(data.secrets)
        setRole(data.role)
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
  }, [id, env, debouncedSearch, reloadKey, handleUnauthorized])

  const selectEnv = (next) => {
    setNotice('')
    setSearchParams(next === 'DEV' ? {} : { env: next }, { replace: true })
  }

  const handleCreated = (secret) => {
    setModalOpen(false)
    setSearch('')
    setNotice(t('secrets.add.success', { nom: secret.nom, env: secret.env }))
    if (secret.env !== env) {
      setSearchParams(secret.env === 'DEV' ? {} : { env: secret.env }, { replace: true })
    } else {
      setReloadKey((k) => k + 1)
    }
  }

  if (status === 'forbidden') {
    return (
      <AppLayout>
        <div className="max-w-5xl mx-auto">
          <BackLink />
          <div className="border border-base-300 rounded-box p-10 text-center bg-base-100">
            <p className="font-semibold mb-1">{t('secrets.forbiddenTitle')}</p>
            <p className="text-sm text-base-content/60">{t('secrets.forbiddenText')}</p>
          </div>
        </div>
      </AppLayout>
    )
  }

  const canAddSomewhere = role && ENVIRONMENTS.some((e) => canAddSecret(role, e))
  const isSearching = debouncedSearch.trim().length > 0

  return (
    <AppLayout>
      <div className="max-w-5xl mx-auto">
        <BackLink />

        <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
          <div className="min-w-0">
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-2xl sm:text-3xl font-bold truncate">{project?.nom ?? '…'}</h1>
              {role && <RoleBadge role={role} />}
            </div>
            <p className="text-sm text-base-content/60">{t('secrets.subtitle')}</p>
          </div>
          {canAddSomewhere && (
            <button
              type="button"
              onClick={() => {
                setNotice('')
                setModalOpen(true)
              }}
              className="btn btn-primary btn-sm h-10 px-5 gap-2"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M12 5v14M5 12h14" />
              </svg>
              {t('secrets.addButton')}
            </button>
          )}
        </div>

        {notice && (
          <p role="status" className="mb-6 px-4 py-3 rounded-field bg-success/10 text-success text-sm">
            {notice}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div role="tablist" aria-label={t('secrets.envLabel')} className="flex gap-1 p-1 bg-base-100 border border-base-300 rounded-box">
            {ENVIRONMENTS.map((e) => (
              <button
                key={e}
                type="button"
                role="tab"
                aria-selected={env === e}
                onClick={() => selectEnv(e)}
                className={`px-4 py-1.5 text-xs font-bold tracking-wider rounded-field transition-colors ${
                  env === e ? 'bg-primary text-primary-content' : 'text-base-content/60 hover:text-base-content'
                }`}
              >
                {e}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            maxLength={160}
            placeholder={t('secrets.searchPlaceholder')}
            aria-label={t('secrets.searchLabel')}
            className="w-full sm:w-64 px-3.5 py-2 bg-base-100 border border-base-300 text-sm placeholder:text-base-content/40 focus:outline-none focus:border-primary transition-colors rounded-field"
          />
        </div>

        <div role="tabpanel" className="bg-base-100 border border-base-300 rounded-box">
          {status === 'loading' && (
            <p className="px-5 py-8 text-sm text-base-content/60">{t('secrets.loading')}</p>
          )}

          {status === 'error' && (
            <p className="px-5 py-8 text-sm text-error">{t('secrets.errorLoad')}</p>
          )}

          {status === 'ready' && secrets.length === 0 && (
            <div className="px-5 py-10 text-center">
              <p className="font-semibold mb-1">
                {isSearching ? t('secrets.noMatch') : t('secrets.emptyTitle', { env })}
              </p>
              {!isSearching && (
                <p className="text-sm text-base-content/60">
                  {canAddSecret(role, env) ? t('secrets.emptyTextCanAdd') : t('secrets.emptyTextReadOnly')}
                </p>
              )}
            </div>
          )}

          {status === 'ready' && secrets.length > 0 && (
            <ul aria-label={t('secrets.listLabel', { env })} className="divide-y divide-base-300">
              {secrets.map((secret) => (
                <SecretRow key={secret.id} secret={secret} />
              ))}
            </ul>
          )}
        </div>
      </div>

      {modalOpen && (
        <AjouterSecretModal
          projectId={id}
          role={role}
          defaultEnv={env}
          onClose={() => setModalOpen(false)}
          onCreated={handleCreated}
          onUnauthorized={handleUnauthorized}
        />
      )}
    </AppLayout>
  )
}
