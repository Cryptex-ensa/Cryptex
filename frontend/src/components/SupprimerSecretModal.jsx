import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from './Modal'
import { deleteSecret } from '../services/secrets'

export default function SupprimerSecretModal({ projectId, secret, env, onClose, onDeleted, onUnauthorized }) {
  const { t } = useTranslation()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleDelete = async () => {
    setError('')
    setLoading(true)
    try {
      await deleteSecret(projectId, secret.id)
      onDeleted(secret)
    } catch (err) {
      if (err.status === 401) return onUnauthorized()
      // déjà supprimé ailleurs : le résultat voulu est atteint
      if (err.status === 404) return onDeleted(secret)
      setError(err.status === 403 ? t('secrets.delete.errorForbidden') : err.message || t('secrets.delete.errorGeneric'))
      setLoading(false)
    }
  }

  return (
    <Modal role="alertdialog" title={t('secrets.delete.title')} busy={loading} onClose={onClose}>
      <p className="text-sm text-base-content/70 mt-3 mb-6">
        {t('secrets.delete.confirm', { nom: secret.nom, env })}
      </p>

      {error && (
        <p role="alert" className="text-error text-xs mb-4">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={loading} className="btn btn-ghost btn-sm" autoFocus>
          {t('secrets.delete.cancel')}
        </button>
        <button type="button" onClick={handleDelete} disabled={loading} className="btn btn-error btn-sm px-5">
          {loading ? t('secrets.delete.submitting') : t('secrets.delete.submit')}
        </button>
      </div>
    </Modal>
  )
}
