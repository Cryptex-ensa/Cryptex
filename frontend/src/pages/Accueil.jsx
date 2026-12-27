import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import Header from '../components/Header'
import DataChip from '../components/DataChip'
import RadarIllustration from '../components/RadarIllustration'
import MarqueeStrip from '../components/MarqueeStrip'
import Tilt3D from '../components/Tilt3D'
import Cube3D from '../components/Cube3D'

export default function Accueil() {
  const { t } = useTranslation()

  return (
    <div className="min-h-screen bg-base-200 text-base-content overflow-hidden relative">
      <div aria-hidden="true" className="grid-floor" />
      <div aria-hidden="true" className="pointer-events-none absolute -top-32 left-1/3 w-[36rem] h-[36rem] rounded-full bg-primary/10 blur-3xl" />

      <Header />

      <div className="relative z-10 max-w-7xl mx-auto px-6 sm:px-10 pt-10 pb-16 grid lg:grid-cols-2 gap-16 items-center">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-base-200 border border-base-300 text-xs font-mono tracking-wider text-accent mb-6">
            <span className="w-1.5 h-1.5 rounded-full bg-accent animate-pulse" />
            {t('home.badge')}
          </div>

          <h1 className="text-3d text-5xl sm:text-6xl font-bold leading-[1.05] mb-6">
            {t('home.titleLine1')}
            <br />
            <span className="text-primary">{t('home.titleLine2')}</span>
          </h1>

          <p className="text-base-content/60 text-lg leading-relaxed max-w-md mb-8">
            {t('home.subtitle')}
          </p>

          <div className="flex flex-wrap gap-3">
            <Link to="/inscription" className="btn btn-primary btn-3d rounded-full px-6 gap-2">
              {t('home.createAccount')}
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </Link>
            <Link to="/connexion" className="btn btn-outline btn-3d rounded-full px-6">
              {t('nav.login')}
            </Link>
          </div>
        </div>

        <Tilt3D className="relative hidden lg:block h-[420px]" max={12}>
          <div className="relative w-full h-full" style={{ transformStyle: 'preserve-3d' }}>
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="h-[380px] w-[380px] rounded-full bg-primary/5 border border-base-300 shadow-2xl" />
            </div>
            <div className="absolute inset-0 layer-3d" style={{ '--z': '30px' }}>
              <RadarIllustration />
            </div>

            <div className="layer-3d absolute inset-0" style={{ '--z': '90px' }}>
              <DataChip className="top-6 right-4">AES-256-GCM</DataChip>
              <DataChip className="bottom-0 left-2">role: admin</DataChip>
            </div>
            <div className="layer-3d absolute inset-0" style={{ '--z': '60px' }}>
              <DataChip className="top-40 -right-2">JWT · HS256</DataChip>
              <DataChip className="bottom-10 right-10">ENV: production</DataChip>
            </div>

            <div className="layer-3d absolute top-4 left-6 float-3d" style={{ '--z': '120px' }}>
              <Cube3D size={56} />
            </div>
          </div>
        </Tilt3D>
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