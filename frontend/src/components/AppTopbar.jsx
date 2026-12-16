import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import ThemeToggle from './ThemeToggle'
import LanguageToggle from './LanguageToggle'
import { useAuth } from '../hooks/useAuth'

export default function AppTopbar({ mobileOpen, onOpenMobile }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { logout } = useAuth()

  const handleLogout = () => {
    logout()
    navigate('/connexion')
  }

  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 px-4 sm:px-10 py-3 bg-base-100 border-b border-base-300">
      <button
        type="button"
        onClick={onOpenMobile}
        aria-label={t('sidebar.openMenu')}
        aria-expanded={mobileOpen}
        aria-controls="app-sidebar"
        className="btn btn-ghost btn-sm btn-circle md:hidden"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      <div className="flex items-center gap-2 ml-auto">
        <LanguageToggle />
        <ThemeToggle />
        <button
          type="button"
          onClick={handleLogout}
          className="btn btn-ghost btn-sm gap-2 text-base-content/70 hover:text-base-content"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9" />
          </svg>
          <span className="hidden sm:inline">{t('nav.logout')}</span>
        </button>
      </div>
    </header>
  )
}
