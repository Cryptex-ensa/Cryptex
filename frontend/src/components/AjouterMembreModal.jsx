import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import Modal from './Modal'
import { ROLES, addMember } from '../services/members'

const MAX_EMAIL_LENGTH = 320
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const inputClass =
  'w-full px-3.5 py-3 bg-base-200 border border-base-300 text-base-content text-sm ' +
  'placeholder:text-base-content/40 focus:outline-none focus:border-primary transition-colors rounded-field'

export default function AjouterMembreModal({ projectId, onClose, onAdded, onUnauthorized }) {
  const { t } = useTranslation()
  const [form, setForm] = useState({ email: '', role: 'DEVELOPPEUR' })
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    const email = form.email.trim().toLowerCase()
    if (!email) return setErrors({ email: t('members.add.errorEmailRequired') })
    if (email.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(email)) {
      return setErrors({ email: t('members.add.errorEmailInvalid') })
    }

    setErrors({})
    setLoading(true)
    try {
      const member = await addMember(projectId, { email, role: form.role })
      onAdded(member)
    } catch (err) {
      if (err.status === 401) return onUnauthorized()
      if (err.status === 404) setErrors({ email: t('members.add.errorUnknown') })
      else if (err.status === 409) setErrors({ email: t('members.add.errorAlreadyMember') })
      else if (err.status === 403) setErrors({ form: t('members.add.errorForbidden') })
      else setErrors({ form: err.message || t('members.add.errorGeneric') })
      setLoading(false)
    }
  }

  return (
    <Modal title={t('members.add.title')} subtitle={t('members.add.subtitle')} busy={loading} onClose={onClose}>
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
        <div>
          <label htmlFor="membre-email" className="block text-xs font-semibold mb-1.5">
            {t('members.add.email')}
          </label>
          <input
            id="membre-email"
            name="email"
            type="email"
            autoFocus
            autoComplete="off"
            maxLength={MAX_EMAIL_LENGTH}
            value={form.email}
            onChange={handleChange}
            placeholder="nom@exemple.com"
            aria-invalid={!!errors.email}
            aria-describedby={errors.email ? 'membre-email-erreur' : undefined}
            className={inputClass}
          />
          {errors.email && (
            <p id="membre-email-erreur" role="alert" className="text-error text-xs mt-1.5">
              {errors.email}
            </p>
          )}
        </div>

        <div>
          <label htmlFor="membre-role" className="block text-xs font-semibold mb-1.5">
            {t('members.add.role')}
          </label>
          <select id="membre-role" name="role" value={form.role} onChange={handleChange} className={inputClass}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {t(`projects.roles.${r}`, r)}
              </option>
            ))}
          </select>
          <p className="text-xs text-base-content/50 mt-1.5">{t(`members.add.roleHint.${form.role}`)}</p>
        </div>

        {errors.form && (
          <p role="alert" className="text-error text-xs">
            {errors.form}
          </p>
        )}

        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={loading} className="btn btn-ghost btn-sm">
            {t('members.add.cancel')}
          </button>
          <button type="submit" disabled={loading} className="btn btn-primary btn-sm px-5">
            {loading ? t('members.add.submitting') : t('members.add.submit')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
