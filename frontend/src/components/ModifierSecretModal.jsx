import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from './Modal'
import PasswordInput from './PasswordInput'
import { updateSecret } from '../services/secrets'

export default function ModifierSecretModal({ projectId, secret, env, onClose, onUpdated, onUnauthorized, onNotFound }) {
  const { t } = useTranslation()
  const [valeur, setValeur] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!valeur) {
      setError(t('secrets.edit.errorValueRequired'))
      return
    }

    setError('')
    setLoading(true)
    try {
      const updated = await updateSecret(projectId, secret.id, valeur)
      onUpdated(updated)
    } catch (err) {
      if (err.status === 401) return onUnauthorized()
      if (err.status === 404) return onNotFound()
      setError(err.status === 403 ? t('secrets.edit.errorForbidden') : err.message || t('secrets.edit.errorGeneric'))
      setLoading(false)
    }
  }

  return (
    <Modal title={t('secrets.edit.title')} subtitle={t('secrets.edit.subtitle')} busy={loading} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-base-content/60">{t('secrets.edit.name')}</dt>
          <dd className="font-mono font-semibold break-all">{secret.nom}</dd>
          <dt className="text-base-content/60">{t('secrets.edit.env')}</dt>
          <dd className="font-semibold">{env}</dd>
        </dl>

        <div>
          <label htmlFor="secret-nouvelle-valeur" className="block text-xs font-semibold mb-1.5">
            {t('secrets.edit.value')}
          </label>
          <PasswordInput
            id="secret-nouvelle-valeur"
            name="valeur"
            value={valeur}
            onChange={(e) => setValeur(e.target.value)}
            placeholder={t('secrets.edit.valuePlaceholder')}
          />
          {error ? (
            <p role="alert" className="text-error text-xs mt-1.5">
              {error}
            </p>
          ) : (
            <p className="text-xs text-base-content/50 mt-1.5">{t('secrets.edit.valueHint')}</p>
          )}
        </div>

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={loading} className="btn btn-ghost btn-sm">
            {t('secrets.edit.cancel')}
          </button>
          <button type="submit" disabled={loading} className="btn btn-primary btn-sm px-5">
            {loading ? t('secrets.edit.submitting') : t('secrets.edit.submit')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
