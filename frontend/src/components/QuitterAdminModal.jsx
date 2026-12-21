import { useTranslation } from 'react-i18next'
import Modal from './Modal'

/** Confirmation quand un ADMIN change son propre rôle : il ne pourra pas revenir en arrière seul. */
export default function QuitterAdminModal({ role, busy, onClose, onConfirm }) {
  const { t } = useTranslation()

  return (
    <Modal
      role="alertdialog"
      title={t('members.role.selfTitle')}
      subtitle={t('members.role.selfText', { role: t(`projects.roles.${role}`, role) })}
      busy={busy}
      onClose={onClose}
    >
      <div className="flex justify-end gap-2">
        <button type="button" autoFocus onClick={onClose} disabled={busy} className="btn btn-ghost btn-sm">
          {t('members.role.selfCancel')}
        </button>
        <button type="button" onClick={onConfirm} disabled={busy} className="btn btn-error btn-sm px-5">
          {busy ? t('members.role.saving') : t('members.role.selfConfirm')}
        </button>
      </div>
    </Modal>
  )
}
