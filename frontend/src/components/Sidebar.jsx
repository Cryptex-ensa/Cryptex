import { useEffect } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Logo from './Logo'
import { ROLE_STYLES } from '../constants/roles'
import { initials } from '../utils/initials'
import { useMyProjects } from '../hooks/useMyProjects'

function FolderIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
      <path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" />
    </svg>
  )
}

function KeyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
      <circle cx="7.5" cy="15.5" r="4.5" />
      <path d="M10.7 12.3L21 2M16 7l3 3M14 9l2 2" />
    </svg>
  )
}

function UsersIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  )
}

function JournalIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5" />
    </svg>
  )
}

/**
 * Sections d'un projet, affichées sous le projet ouvert (comme Vercel / GitHub).
 * adminOnly : la section n'apparaît que si l'utilisateur est ADMIN du projet
 * (le backend refuse de toute façon les autres rôles).
 */
const PROJECT_SECTIONS = [
  { key: 'secrets', path: '', end: true, Icon: KeyIcon },
  { key: 'members', path: '/membres', end: false, Icon: UsersIcon },
  { key: 'audit', path: '/journal', end: false, Icon: JournalIcon, adminOnly: true },
]

function ShieldIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  )
}

function ChevronIcon({ collapsed }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`transition-transform ${collapsed ? 'rotate-180' : ''}`}
    >
      <path d="M15 18l-6-6 6-6" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  )
}

const linkBase = 'flex items-center gap-3 px-3 py-2.5 rounded-field text-sm font-medium transition-colors'
const linkActive = 'bg-primary/10 text-primary'
const linkInactive = 'text-base-content/60 hover:text-base-content hover:bg-base-300/50'

/**
 * Barre latérale de l'application.
 * - Ordinateur (md+) : réductible avec la flèche (icônes seules).
 * - Mobile : tiroir qui glisse depuis la gauche, ouvert par le hamburger de la barre du haut.
 */
export default function Sidebar({ collapsed, onToggleCollapsed, mobileOpen, onCloseMobile }) {
  const { t } = useTranslation()
  const projects = useMyProjects()
  const { pathname } = useLocation()
  const openProjectId = pathname.match(/^\/projets\/([^/]+)/)?.[1] ?? null

  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e) => {
      if (e.key === 'Escape') onCloseMobile()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen, onCloseMobile])

  // En mobile le tiroir est toujours affiché en entier, même si la version ordinateur est réduite.
  const showLabels = !collapsed || mobileOpen
  const compact = !showLabels

  return (
    <>
      {mobileOpen && (
        <div
          data-testid="sidebar-overlay"
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        id="app-sidebar"
        data-collapsed={collapsed}
        className={[
          'fixed inset-y-0 left-0 z-50 w-64 flex flex-col gap-4 px-3 py-6 bg-base-100 border-r border-base-300',
          'transition-transform duration-200 ease-out',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
          'md:sticky md:top-0 md:h-screen md:translate-x-0 md:transition-[width]',
          collapsed ? 'md:w-16' : 'md:w-60',
        ].join(' ')}
      >
        <div className={`flex items-center px-1 mb-6 ${compact ? 'justify-center' : 'justify-between'}`}>
          <Link to="/projets" onClick={onCloseMobile} aria-label="Cryptex">
            <Logo size="sm" showText={showLabels} />
          </Link>
          <button
            type="button"
            onClick={onCloseMobile}
            className="btn btn-ghost btn-sm btn-circle md:hidden"
            aria-label={t('sidebar.closeMenu')}
          >
            <CloseIcon />
          </button>
        </div>

        <nav aria-label={t('sidebar.label')} className="flex flex-col gap-1 flex-1 min-h-0">
          <NavLink
            to="/projets"
            end
            onClick={onCloseMobile}
            title={compact ? t('sidebar.projects') : undefined}
            aria-label={compact ? t('sidebar.projects') : undefined}
            className={({ isActive }) =>
              `${linkBase} ${isActive ? linkActive : linkInactive} ${compact ? 'justify-center px-0' : ''}`
            }
          >
            <FolderIcon />
            {showLabels && <span>{t('sidebar.projects')}</span>}
          </NavLink>

          {projects.length > 0 && (
            <ul
              aria-label={t('sidebar.myProjects')}
              className={`flex flex-col gap-0.5 mt-1 overflow-y-auto ${compact ? '' : 'pl-3 ml-4 border-l border-base-300'}`}
            >
              {projects.map((project) => {
                const style = ROLE_STYLES[project.role] || ROLE_STYLES.LECTEUR
                return (
                  <li key={project.id}>
                    <NavLink
                      to={`/projets/${project.id}`}
                      onClick={onCloseMobile}
                      title={project.nom}
                      aria-label={compact ? project.nom : undefined}
                      className={({ isActive }) =>
                        `flex items-center gap-2.5 px-2 py-1.5 rounded-field text-sm transition-colors ${
                          isActive ? linkActive : linkInactive
                        } ${compact ? 'justify-center px-0' : ''}`
                      }
                    >
                      <span
                        className={`w-6 h-6 shrink-0 rounded-md flex items-center justify-center text-[10px] font-bold ${style.avatar}`}
                        aria-hidden="true"
                      >
                        {initials(project.nom)}
                      </span>
                      {showLabels && <span className="truncate">{project.nom}</span>}
                    </NavLink>
                    {showLabels && project.id === openProjectId && (
                      <ul
                        aria-label={t('sidebar.projectSections', { nom: project.nom })}
                        className="flex flex-col gap-0.5 mt-0.5 ml-5 pl-3 border-l border-base-300"
                      >
                        {PROJECT_SECTIONS.filter((s) => !s.adminOnly || project.role === 'ADMIN').map(({ key, path, end, Icon }) => (
                          <li key={key}>
                            <NavLink
                              to={`/projets/${project.id}${path}`}
                              end={end}
                              onClick={onCloseMobile}
                              className={({ isActive }) =>
                                `flex items-center gap-2 px-2 py-1.5 rounded-field text-xs transition-colors ${
                                  isActive ? linkActive + ' font-semibold' : linkInactive
                                }`
                              }
                            >
                              <Icon />
                              {t(`sidebar.sections.${key}`)}
                            </NavLink>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </nav>

        <NavLink
          to="/securite"
          onClick={onCloseMobile}
          title={compact ? t('sidebar.security') : undefined}
          aria-label={compact ? t('sidebar.security') : undefined}
          className={({ isActive }) =>
            `${linkBase} ${isActive ? linkActive : linkInactive} ${compact ? 'justify-center px-0' : ''} mb-1`
          }
        >
          <ShieldIcon />
          {showLabels && <span>{t('sidebar.security')}</span>}
        </NavLink>

        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-expanded={!collapsed}
          aria-controls="app-sidebar"
          aria-label={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          title={collapsed ? t('sidebar.expand') : t('sidebar.collapse')}
          className={`hidden md:flex items-center gap-3 px-3 py-2.5 rounded-field text-sm text-base-content/60 hover:text-base-content hover:bg-base-300/50 transition-colors ${collapsed ? 'justify-center px-0' : ''}`}
        >
          <ChevronIcon collapsed={collapsed} />
          {!collapsed && <span>{t('sidebar.collapse')}</span>}
        </button>
      </aside>
    </>
  )
}
