import { useTranslation } from 'react-i18next'
import { ROLE_STYLES } from '../constants/roles'
import { ROLES } from '../services/members'

/** Badge de rôle modifiable (ADMIN seulement). Verrouillé pour le dernier ADMIN du projet. */
export default function RoleSelect({ member, saving, disabled, lastAdmin, onChange }) {
  const { t } = useTranslation()
  const style = ROLE_STYLES[member.role] || ROLE_STYLES.LECTEUR
  const hintId = `role-verrouille-${member.id}`

  return (
    <div className="flex items-center gap-2">
      <div className="relative inline-flex">
        <select
          value={member.role}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled || lastAdmin}
          aria-label={t('members.role.label', { nom: member.nom })}
          aria-describedby={lastAdmin ? hintId : undefined}
          title={lastAdmin ? t('members.role.lastAdmin') : undefined}
          className={`appearance-none pl-2.5 pr-7 py-1.5 rounded-field text-[10px] font-bold tracking-wider cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-70 ${style.badge}`}
        >
          {ROLES.map((r) => (
            <option key={r} value={r} className="bg-base-100 text-base-content">
              {t(`projects.roles.${r}`, r)}
            </option>
          ))}
        </select>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          aria-hidden="true"
          className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none text-base-content/60"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </div>
      {lastAdmin && (
        <span id={hintId} className="sr-only">
          {t('members.role.lastAdmin')}
        </span>
      )}
      {saving && <span className="text-xs text-base-content/50">{t('members.role.saving')}</span>}
    </div>
  )
}
