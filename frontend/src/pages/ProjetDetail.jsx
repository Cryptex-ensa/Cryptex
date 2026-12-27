import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import AppLayout from '../components/AppLayout'
import RoleBadge from '../components/RoleBadge'
import AjouterSecretModal from '../components/AjouterSecretModal'
import ModifierSecretModal from '../components/ModifierSecretModal'
import SupprimerSecretModal from '../components/SupprimerSecretModal'
import SecretRow from '../components/SecretRow'
import { fetchProjects } from '../services/projects'
import { ENVIRONMENTS, canAddSecret, fetchSecrets } from '../services/secrets'
import AlertesDepart from '../components/AlertesDepart'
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

export default function ProjetDetail() {
  const { id } = useParams()
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()

  const envParam = searchParams.get('env')
  const env = ENVIRONMENTS.includes(envParam) ? envParam : 'DEV'
  // Filtre « Modifiés récemment » gardé dans l'adresse (?recents=true), comme l'onglet.
  const recents = searchParams.get('recents') === 'true'
  const listKey = `${env}|${recents}`

  const [project, setProject] = useState(null)
  const [role, setRole] = useState(null)
  const [secrets, setSecrets] = useState([])
  // onglet et filtre des secrets actuellement chargés (évite d'afficher l'ancienne liste)
  const [loadedKey, setLoadedKey] = useState(null)
  const [status, setStatus] = useState('loading')
  const [search, setSearch] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState(null)
  const [deleting, setDeleting] = useState(null)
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
    fetchSecrets(id, { env, q: debouncedSearch, recents })
      .then((data) => {
        if (cancelled) return
        setSecrets(data.secrets)
        setLoadedKey(`${env}|${recents}`)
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
  }, [id, env, recents, debouncedSearch, reloadKey, handleUnauthorized])

  const listParams = (nextEnv, nextRecents) => ({
    ...(nextEnv === 'DEV' ? {} : { env: nextEnv }),
    ...(nextRecents ? { recents: 'true' } : {}),
  })

  const selectEnv = (next) => {
    setNotice('')
    setSearchParams(listParams(next, recents), { replace: true })
  }

  const toggleRecents = () => {
    setNotice('')
    setSearchParams(listParams(env, !recents), { replace: true })
  }

  const handleCreated = (secret) => {
    setModalOpen(false)
    setSearch('')
    setNotice(t('secrets.add.success', { nom: secret.nom, env: secret.env }))
    if (secret.env !== env) {
      setSearchParams(listParams(secret.env, recents), { replace: true })
    } else {
      setReloadKey((k) => k + 1)
    }
  }

  const reload = () => setReloadKey((k) => k + 1)

  const handleUpdated = (secret) => {
    setEditing(null)
    setNotice(t('secrets.edit.success', { nom: secret.nom, env: secret.env }))
    reload()
  }

  const handleDeleted = (secret) => {
    setDeleting(null)
    setNotice(t('secrets.delete.success', { nom: secret.nom, env }))
    reload()
  }

  // Le secret a disparu entre-temps (supprimé par quelqu'un d'autre) : on rafraîchit la liste.
  const handleNotFound = () => {
    setEditing(null)
    setNotice('')
    reload()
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
  // Pendant un changement d'onglet, on montre « Chargement » plutôt que la liste de l'ancien environnement.
  const listStatus = status === 'ready' && loadedKey !== listKey ? 'loading' : status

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
          <div className="flex flex-wrap gap-2">
          <Link to={`/projets/${id}/membres`} className="btn btn-ghost btn-sm h-10 px-4 gap-2 border border-base-300">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            {t('members.link')}
          </Link>
          {role === 'ADMIN' && (
            <Link to={`/projets/${id}/journal`} className="btn btn-ghost btn-sm h-10 px-4 gap-2 border border-base-300">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" />
              </svg>
              {t('audit.link')}
            </Link>
          )}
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
        </div>

        <AlertesDepart projectId={id} role={role} refreshKey={reloadKey} onUnauthorized={handleUnauthorized} />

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

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            aria-pressed={recents}
            onClick={toggleRecents}
            title={t('secrets.recentFilterHint')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium border rounded-field transition-colors ${
              recents
                ? 'bg-primary/10 border-primary text-primary'
                : 'bg-base-100 border-base-300 text-base-content/70 hover:text-base-content'
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="9" />
              <path d="M12 7v5l3 2" />
            </svg>
            {t('secrets.recentFilter')}
          </button>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            maxLength={160}
            placeholder={t('secrets.searchPlaceholder')}
            aria-label={t('secrets.searchLabel')}
            className="flex-1 sm:flex-none w-full sm:w-64 px-3.5 py-2 bg-base-100 border border-base-300 text-sm placeholder:text-base-content/40 focus:outline-none focus:border-primary transition-colors rounded-field"
          />
          </div>
        </div>

        <div role="tabpanel" className="bg-base-100 border border-base-300 rounded-box">
          {listStatus === 'loading' && (
            <p className="px-5 py-8 text-sm text-base-content/60">{t('secrets.loading')}</p>
          )}

          {status === 'error' && (
            <p className="px-5 py-8 text-sm text-error">{t('secrets.errorLoad')}</p>
          )}

          {listStatus === 'ready' && secrets.length === 0 && (
            <div className="px-5 py-10 text-center">
              <p className="font-semibold mb-1">
                {isSearching
                  ? t('secrets.noMatch')
                  : recents
                    ? t('secrets.noRecent', { env })
                    : t('secrets.emptyTitle', { env })}
              </p>
              {recents && !isSearching && (
                <button type="button" onClick={toggleRecents} className="text-sm text-primary hover:underline">
                  {t('secrets.showAll')}
                </button>
              )}
              {!isSearching && !recents && (
                <p className="text-sm text-base-content/60">
                  {canAddSecret(role, env) ? t('secrets.emptyTextCanAdd') : t('secrets.emptyTextReadOnly')}
                </p>
              )}
            </div>
          )}

          {listStatus === 'ready' && secrets.length > 0 && (
            <ul aria-label={t('secrets.listLabel', { env })} className="divide-y divide-base-300">
              {secrets.map((secret) => (
                <SecretRow
                  // la date de modification dans la clé : une valeur révélée puis modifiée
                  // est masquée au lieu d'afficher l'ancienne valeur
                  key={`${secret.id}:${secret.modifieLe ?? ''}`}
                  projectId={id}
                  secret={secret}
                  env={env}
                  role={role}
                  onEdit={(s) => {
                    setNotice('')
                    setEditing(s)
                  }}
                  onDelete={(s) => {
                    setNotice('')
                    setDeleting(s)
                  }}
                  onUnauthorized={handleUnauthorized}
                  onNotFound={handleNotFound}
                />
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

      {editing && (
        <ModifierSecretModal
          projectId={id}
          secret={editing}
          env={env}
          onClose={() => setEditing(null)}
          onUpdated={handleUpdated}
          onUnauthorized={handleUnauthorized}
          onNotFound={handleNotFound}
        />
      )}

      {deleting && (
        <SupprimerSecretModal
          projectId={id}
          secret={deleting}
          env={env}
          onClose={() => setDeleting(null)}
          onDeleted={handleDeleted}
          onUnauthorized={handleUnauthorized}
        />
      )}
    </AppLayout>
  )
}
