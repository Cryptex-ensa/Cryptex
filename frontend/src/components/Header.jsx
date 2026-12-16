import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Logo from './Logo'
import ThemeToggle from './ThemeToggle'
import LanguageToggle from './LanguageToggle'
import { useAuth } from '../hooks/useAuth'

export default function Header() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { isAuthenticated, logout } = useAuth()

  const handleLogout = () => {
    logout()
    navigate('/connexion')
  }

  return (
    <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 py-6 max-w-7xl mx-auto">
      <Logo size="sm" />
      <div className="flex items-center gap-3">
        <LanguageToggle />
        <ThemeToggle />
        {isAuthenticated ? (
          <>
            <Link to="/projets" className="btn btn-primary btn-sm rounded-full px-5">
              {t('nav.projects')}
            </Link>
            <button onClick={handleLogout} className="btn btn-ghost btn-sm rounded-full px-5">
              {t('nav.logout')}
            </button>
          </>
        ) : (
          <>
            <Link to="/connexion" className="btn btn-ghost btn-sm hidden sm:inline-flex">
              {t('nav.login')}
            </Link>
            <Link to="/inscription" className="btn btn-primary btn-sm rounded-full px-5">
              {t('nav.register')}
            </Link>
          </>
        )}
      </div>
    </header>
  )
}