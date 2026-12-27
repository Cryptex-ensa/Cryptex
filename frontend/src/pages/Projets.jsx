import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import AppLayout from '../components/AppLayout'
import CreerProjetModal from '../components/CreerProjetModal'
import RoleBadge from '../components/RoleBadge'
import { ROLE_STYLES } from '../constants/roles'
import { initials } from '../utils/initials'
import { notifyProjectsChanged } from '../hooks/useMyProjects'
import { fetchProjects } from '../services/projects'
import { useAuth } from '../hooks/useAuth'


function ProjectCard({ project }) {
  const style = ROLE_STYLES[project.role] || ROLE_STYLES.LECTEUR

  return (
    <article className="relative bg-base-100 border border-base-300 rounded-box p-5 hover:border-primary/50 focus-within:border-primary transition-colors">
      <div className="flex items-start justify-between mb-4">
        <div className={`w-10 h-10 rounded-field flex items-center justify-center text-sm font-bold ${style.avatar}`}>
          {initials(project.nom)}
        </div>
        <RoleBadge role={project.role} />
      </div>
      <h2 className="font-bold truncate" title={project.nom}>
        <Link to={`/projets/${project.id}`} className="focus:outline-none after:absolute after:inset-0">
          {project.nom}
        </Link>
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
  const location = useLocation()
  // message transmis par une autre page (ex. « Vous avez quitté le projet X »)
  const [notice, setNotice] = useState(location.state?.notice ?? '')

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
    notifyProjectsChanged()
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
