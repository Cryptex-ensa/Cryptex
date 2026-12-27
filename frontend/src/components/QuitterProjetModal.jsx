import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from './Modal'
import { leaveProject } from '../services/members'

/** Confirmation avant de quitter un projet (CRY-31). Le dernier Admin doit d'abord en nommer un autre. */
export default function QuitterProjetModal({ projectId, projectName, lastAdmin, onClose, onLeft, onUnauthorized }) {
  const { t } = useTranslation()
  const [error, setError] = useState(lastAdmin ? t('members.leave.errorLastAdmin') : '')
  const [loading, setLoading] = useState(false)
  const blocked = lastAdmin || error === t('members.leave.errorLastAdmin')

  const handleLeave = async () => {
    setError('')
    setLoading(true)
    try {
      await leaveProject(projectId)
      onLeft()
    } catch (err) {
      if (err.status === 401) return onUnauthorized()
      // plus membre (déjà retiré) : le résultat voulu est atteint
      if (err.status === 403) return onLeft()
      setError(err.status === 409 ? t('members.leave.errorLastAdmin') : t('members.leave.errorGeneric'))
      setLoading(false)
    }
  }

  return (
    <Modal
      role="alertdialog"
      title={t('members.leave.title', { projet: projectName ?? '' })}
      busy={loading}
      onClose={onClose}
    >
      <p className="text-sm text-base-content/70 mt-3 mb-6">{t('members.leave.confirm')}</p>

      {error && (
        <p role="alert" className="text-error text-xs mb-4">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} disabled={loading} className="btn btn-ghost btn-sm" autoFocus>
          {t('members.leave.cancel')}
        </button>
        <button type="button" onClick={handleLeave} disabled={loading || blocked} className="btn btn-error btn-sm px-5">
          {loading ? t('members.leave.submitting') : t('members.leave.submit')}
        </button>
      </div>
    </Modal>
  )
}
