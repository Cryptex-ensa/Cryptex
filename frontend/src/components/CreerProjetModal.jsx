import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createProject } from '../services/projects'

const MAX_LENGTH = 160

const inputClass =
  'w-full px-3.5 py-3 bg-base-200 border border-base-300 text-base-content text-sm ' +
  'placeholder:text-base-content/40 focus:outline-none focus:border-primary transition-colors rounded-field'

export default function CreerProjetModal({ onClose, onCreated, onUnauthorized }) {
  const { t } = useTranslation()
  const [nom, setNom] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !loading) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, loading])

  const handleSubmit = async (e) => {
    e.preventDefault()
    const value = nom.trim()

    if (!value) {
      setError(t('projects.create.errorRequired'))
      return
    }
    if (value.length > MAX_LENGTH) {
      setError(t('projects.create.errorTooLong'))
      return
    }

    setError('')
    setLoading(true)
    try {
      const project = await createProject(value)
      onCreated(project)
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized()
        return
      }
      setError(err.message || t('projects.create.errorGeneric'))
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={() => !loading && onClose()} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="creer-projet-titre"
        className="relative w-full max-w-md bg-base-100 border border-base-300 rounded-box p-6 shadow-xl"
      >
        <h2 id="creer-projet-titre" className="text-lg font-bold mb-1">
          {t('projects.create.title')}
        </h2>
        <p className="text-sm text-base-content/60 mb-6">{t('projects.create.subtitle')}</p>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
          <div>
            <label htmlFor="nom-projet" className="block text-xs font-semibold mb-1.5">
              {t('projects.create.name')}
            </label>
            <input
              id="nom-projet"
              name="nom"
              type="text"
              autoFocus
              maxLength={MAX_LENGTH}
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              placeholder={t('projects.create.namePlaceholder')}
              aria-invalid={!!error}
              aria-describedby={error ? 'nom-projet-erreur' : undefined}
              className={inputClass}
            />
            {error && (
              <p id="nom-projet-erreur" className="text-error text-xs mt-1.5">
                {error}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="btn btn-ghost btn-sm"
            >
              {t('projects.create.cancel')}
            </button>
            <button
              type="submit"
              disabled={loading}
              className="btn btn-primary btn-sm px-5"
            >
              {loading ? t('projects.create.submitting') : t('projects.create.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
