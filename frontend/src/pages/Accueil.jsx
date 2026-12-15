import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Logo from '../components/Logo'
import ThemeToggle from '../components/ThemeToggle'
import LanguageToggle from '../components/LanguageToggle'
import DataChip from '../components/DataChip'
import RadarIllustration from '../components/RadarIllustration'
import MarqueeStrip from '../components/MarqueeStrip'

export default function Accueil() {
  const { t } = useTranslation()

  return (
    <div className="min-h-screen bg-base-200 text-base-content overflow-hidden relative">
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 py-6 max-w-7xl mx-auto">
        <Logo size="sm" />
        <div className="flex items-center gap-3">
          <LanguageToggle />
          <ThemeToggle />
          <Link to="/connexion" className="btn btn-ghost btn-sm hidden sm:inline-flex">
            {t('nav.login')}
          </Link>
          <Link to="/inscription" className="btn btn-primary btn-sm rounded-full px-5">
            {t('nav.register')}
          </Link>
        </div>
      </header>

      <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 pt-10 pb-16 grid lg:grid-cols-2 gap-16 items-center">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-base-200 border border-base-300 text-xs font-mono tracking-wider text-accent mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
            {t('home.badge')}
          </div>

          <h1 className="text-5xl sm:text-6xl font-bold leading-[1.05] mb-6">
            {t('home.titleLine1')}
            <br />
            <span className="text-primary">{t('home.titleLine2')}</span>
          </h1>

          <p className="text-base-content/60 text-lg leading-relaxed max-w-md mb-8">
            {t('home.subtitle')}
          </p>

          <div className="flex flex-wrap gap-3">
            <Link to="/inscription" className="btn btn-primary rounded-full px-6 gap-2">
              {t('home.createAccount')}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
            <Link to="/connexion" className="btn btn-outline rounded-full px-6">
              {t('nav.login')}
            </Link>
          </div>
        </div>

        <div className="relative hidden lg:block h-[420px]">
          <RadarIllustration />

          <DataChip className="top-6 right-4">AES-256-GCM</DataChip>
          <DataChip className="top-40 -right-2">JWT · HS256</DataChip>
          <DataChip className="bottom-10 right-10">ENV: production</DataChip>
          <DataChip className="bottom-0 left-2">role: admin</DataChip>
        </div>
      </div>

      <div className="relative z-10">
        <MarqueeStrip
          items={[
            t('home.marquee.item1'),
            t('home.marquee.item2'),
            t('home.marquee.item3'),
            t('home.marquee.item4'),
            t('home.marquee.item5'),
            t('home.marquee.item6'),
          ]}
        />
      </div>
    </div>
  )
}