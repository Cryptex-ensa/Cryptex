import { Link, NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import ThemeToggle from './ThemeToggle'
import LanguageToggle from './LanguageToggle'
import Logo from './Logo'
import RadarIllustration from './RadarIllustration'
import DataChip from './DataChip'
import Tilt3D from './Tilt3D'
import Cube3D from './Cube3D'

function BackToHome({ label }) {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-1.5 text-sm text-base-content/60 hover:text-base-content transition-colors w-fit"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M19 12H5M12 19l-7-7 7-7" />
      </svg>
      {label}
    </Link>
  )
}

export default function AuthLayout({ title, subtitle, children }) {
  const { t } = useTranslation()

  const tabBase = 'flex-1 text-center py-2.5 text-sm font-semibold rounded-field transition-colors'
  const tabActive = 'bg-primary text-primary-content shadow-md shadow-primary/30'
  const tabInactive = 'bg-transparent text-base-content/60 hover:text-base-content'

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-base-200 text-base-content">
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-8 xl:p-12 bg-base-200 border-r border-base-300 relative overflow-hidden">
        <div aria-hidden="true" className="grid-floor" />

        <div className="relative z-10">
          <BackToHome label={t('auth.backToHome')} />
        </div>

        <Tilt3D className="absolute top-6 left-1/2 -translate-x-1/2 w-72 h-72" max={14}>
          <div className="relative w-full h-full" style={{ transformStyle: 'preserve-3d' }}>
            <div className="absolute inset-0 flex items-center justify-center layer-3d" style={{ '--z': '20px' }}>
              <div className="w-56 h-56">
                <RadarIllustration />
              </div>
            </div>

            <div className="layer-3d absolute inset-0" style={{ '--z': '70px' }}>
              <DataChip className="top-0 right-0">AES-256-GCM</DataChip>
              <DataChip className="bottom-0 left-0">role: admin</DataChip>
            </div>
            <div className="layer-3d absolute inset-0" style={{ '--z': '45px' }}>
              <DataChip className="top-28 -right-6">JWT · HS256</DataChip>
              <DataChip className="bottom-6 right-0">ENV: production</DataChip>
            </div>

            <div className="layer-3d absolute top-24 -left-24 float-3d" style={{ '--z': '100px' }}>
              <Cube3D size={44} />
            </div>
          </div>
        </Tilt3D>

        <div className="relative z-10 mt-auto">
          <div className="mb-6">
            <Link to="/">
              <Logo />
            </Link>
          </div>

          <p className="text-sm text-base-content/60 leading-relaxed max-w-sm mb-8">
            {t('auth.brandText')}
          </p>

          <ul className="space-y-3 mb-10">
            {[t('auth.feature1'), t('auth.feature2'), t('auth.feature3')].map((item) => (
              <li key={item} className="flex items-center gap-2.5 text-sm text-base-content/60">
                <span className="flex items-center justify-center w-5 h-5 rounded-md bg-accent/15 text-accent text-xs shrink-0">
                  ✓
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-base-content/40">© 2026 Cryptex</p>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center px-4 py-10 sm:p-6 relative min-h-screen lg:min-h-0">
        <div className="absolute top-3 right-3 sm:top-6 sm:right-6 flex items-center gap-1">
          <LanguageToggle />
          <ThemeToggle />
        </div>

        <div className="w-full max-w-sm sm:card-3d sm:p-8 sm:max-w-md">
          <div className="lg:hidden mb-4">
            <BackToHome label={t('auth.backToHome')} />
          </div>

          <div className="flex lg:hidden flex-col items-center mb-8">
            <div className="w-28 h-28 mb-4">
              <RadarIllustration />
            </div>
            <Link to="/">
              <Logo size="sm" />
            </Link>
          </div>

          <div className="flex gap-1 p-1 mb-6 sm:mb-8 bg-base-200 border border-base-300 rounded-box">
            <NavLink
              to="/connexion"
              className={({ isActive }) => `${tabBase} ${isActive ? tabActive : tabInactive}`}
            >
              {t('auth.tabLogin')}
            </NavLink>
            <NavLink
              to="/inscription"
              className={({ isActive }) => `${tabBase} ${isActive ? tabActive : tabInactive}`}
            >
              {t('auth.tabRegister')}
            </NavLink>
          </div>

          <h1 className="text-xl sm:text-2xl font-bold mb-1.5">{title}</h1>
          <p className="text-sm text-base-content/60 mb-6 sm:mb-7">{subtitle}</p>

          {children}
        </div>
      </div>
    </div>
  )
}