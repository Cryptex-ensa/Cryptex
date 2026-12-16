import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import AppLayout from '../components/AppLayout'
import CreerProjetModal from '../components/CreerProjetModal'
import { fetchProjects } from '../services/projects'
import { useAuth } from '../hooks/useAuth'

const ROLE_STYLES = {
  ADMIN: { badge: 'bg-primary/15 text-primary', avatar: 'bg-primary/15 text-primary' },
  DEVELOPPEUR: { badge: 'bg-accent/15 text-accent', avatar: 'bg-accent/15 text-accent' },
  LECTEUR: { badge: 'bg-base-300 text-base-content/60', avatar: 'bg-base-300 text-base-content/70' },
}

function initials(nom) {
  const words = nom.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? words[0][0] + words[1][0] : nom.trim().slice(0, 2)
  return letters.toUpperCase()
}

function ProjectCard({ project }) {
  const { t } = useTranslation()
  const style = ROLE_STYLES[project.role] || ROLE_STYLES.LECTEUR

  return (
    <article className="bg-base-100 border border-base-300 rounded-box p-5 hover:border-primary/50 transition-colors">
      <div className="flex items-start justify-between mb-4">
        <div className={`w-10 h-10 rounded-field flex items-center justify-center text-sm font-bold ${style.avatar}`}>
          {initials(project.nom)}
        </div>
        <span className={`px-2.5 py-1 rounded-field text-[10px] font-bold tracking-wider ${style.badge}`}>
          {t(`projects.roles.${project.role}`, project.role)}
        </span>
      </div>
      <h2 className="font-bold truncate" title={project.nom}>
        {project.nom}
      </h2>
    </article>
  )
}

export default function Projets() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [projects, setProjects] = useState([])
  const [status, setStatus] = useState('loading')
  const [modalOpen, setModalOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const handleUnauthorized = useCallback(() => {
    logout()
    navigate('/connexion')
  }, [logout, navigate])

  useEffect(() => {
    let cancelled = false
    fetchProjects()
      .then((data) => {
        if (cancelled) return
        setProjects(data)
        setStatus('ready')
      })
      .catch((err) => {
        if (cancelled) return
        if (err.status === 401) {
          handleUnauthorized()
          return
        }
        setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [handleUnauthorized])

  const handleCreated = (project) => {
    setProjects((list) => [project, ...list])
    setStatus('ready')
    setModalOpen(false)
    setNotice(t('projects.create.success', { nom: project.nom }))
  }

  return (
    <AppLayout>
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold mb-1">{t('projects.title')}</h1>
            <p className="text-sm text-base-content/60">{t('projects.subtitle')}</p>
          </div>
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
            {t('projects.createButton')}
          </button>
        </div>

        {notice && (
          <p role="status" className="mb-6 px-4 py-3 rounded-field bg-success/10 text-success text-sm">
            {notice}
          </p>
        )}

        {status === 'loading' && (
          <p className="text-sm text-base-content/60">{t('projects.loading')}</p>
        )}

        {status === 'error' && (
          <p className="text-sm text-error">{t('projects.errorLoad')}</p>
        )}

        {status === 'ready' && projects.length === 0 && (
          <div className="border border-dashed border-base-300 rounded-box p-10 text-center">
            <p className="font-semibold mb-1">{t('projects.emptyTitle')}</p>
            <p className="text-sm text-base-content/60">{t('projects.emptyText')}</p>
          </div>
        )}

        {status === 'ready' && projects.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map((project) => (
              <ProjectCard key={project.id} project={project} />
            ))}
          </div>
        )}
      </div>

      {modalOpen && (
        <CreerProjetModal
          onClose={() => setModalOpen(false)}
          onCreated={handleCreated}
          onUnauthorized={handleUnauthorized}
        />
      )}
    </AppLayout>
  )
}
