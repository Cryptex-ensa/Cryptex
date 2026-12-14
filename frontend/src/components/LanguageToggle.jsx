import { useTranslation } from 'react-i18next'

export default function LanguageToggle() {
  const { i18n } = useTranslation()
  const isFr = i18n.language === 'fr'

  return (
    <button
      onClick={() => i18n.changeLanguage(isFr ? 'en' : 'fr')}
      className="btn btn-ghost btn-sm"
      aria-label="Changer de langue"
      title="Changer de langue"
    >
      {isFr ? 'FR' : 'EN'}
    </button>
  )
}