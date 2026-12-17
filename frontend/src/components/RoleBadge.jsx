import { useTranslation } from 'react-i18next'
import { ROLE_STYLES } from '../constants/roles'

export default function RoleBadge({ role }) {
  const { t } = useTranslation()
  const style = ROLE_STYLES[role] || ROLE_STYLES.LECTEUR

  return (
    <span className={`px-2.5 py-1 rounded-field text-[10px] font-bold tracking-wider ${style.badge}`}>
      {t(`projects.roles.${role}`, role)}
    </span>
  )
}
