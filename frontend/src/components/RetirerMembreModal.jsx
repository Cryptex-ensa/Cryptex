import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from './Modal'
import { removeMember } from '../services/members'

/** Confirmation avant de retirer un membre du projet (CRY-30). */
export default function RetirerMembreModal({ projectId, member, onClose, onRemoved, onUnauthorized }) {
  const { t } = useTranslation()
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleRemove = async () => {
    setError('')
    setLoading(true)
    try {
      await removeMember(projectId, member.id)
      onRemoved(member)
    } catch (err) {
      if (err.status === 401) return onUnauthorized()
      // déjà retiré entre-temps : le résultat voulu est atteint
      if (err.status === 404) return onRemoved(member)
      if (err.status === 409) setError(t('members.remove.errorLastAdmin'))
      else if (err.status === 403) setError(t('members.remove.errorForbidden'))
      else setError(t('members.remove.errorGeneric'))
      setLoading(false)
    }
  }

  return (
    <Modal role="alertdialog" title={t('members.remove.title', { nom: member.nom })} busy={loading} onClose={onClose}>
      <p className="text-sm text-base-content/70 mt-3 mb-2">
        {t('members.remove.confirm', { nom: member.nom, email: member.email })}
      </p>
      <p className="text-xs text-base-content/50 mb-6">{t('members.remove.alertHint')}</p>

      {error && (
        <p role="alert" className="text-error text-xs mb-4">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={loading} className="btn btn-ghost btn-sm" autoFocus>
          {t('members.remove.cancel')}
        </button>
        <button type="button" onClick={handleRemove} disabled={loading} className="btn btn-error btn-sm px-5">
          {loading ? t('members.remove.submitting') : t('members.remove.submit')}
        </button>
      </div>
    </Modal>
  )
}
