import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import PasswordInput from './PasswordInput'
import { ENVIRONMENTS, canAddSecret, createSecret } from '../services/secrets'

const MAX_NAME_LENGTH = 160

const inputClass =
  'w-full px-3.5 py-3 bg-base-200 border border-base-300 text-base-content text-sm font-mono ' +
  'placeholder:text-base-content/40 focus:outline-none focus:border-primary transition-colors rounded-field'

export default function AjouterSecretModal({ projectId, role, defaultEnv, onClose, onCreated, onUnauthorized }) {
  const { t } = useTranslation()
  const allowedEnvs = ENVIRONMENTS.filter((env) => canAddSecret(role, env))
  const [form, setForm] = useState({
    nom: '',
    valeur: '',
    env: allowedEnvs.includes(defaultEnv) ? defaultEnv : allowedEnvs[0],
  })
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !loading) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, loading])

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const validate = () => {
    const next = {}
    const nom = form.nom.trim()
    if (!nom) next.nom = t('secrets.add.errorNameRequired')
    else if (nom.length > MAX_NAME_LENGTH) next.nom = t('secrets.add.errorNameTooLong')
    if (!form.valeur) next.valeur = t('secrets.add.errorValueRequired')
    return next
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setLoading(true)
    try {
      const secret = await createSecret(projectId, {
        nom: form.nom.trim(),
        valeur: form.valeur,
        env: form.env,
      })
      onCreated(secret)
    } catch (err) {
      if (err.status === 401) {
        onUnauthorized()
        return
      }
      if (err.status === 409) {
        setErrors({ nom: t('secrets.add.errorDuplicate', { env: form.env }) })
      } else if (err.status === 403) {
        setErrors({ form: t('secrets.add.errorForbidden') })
      } else {
        setErrors({ form: err.message || t('secrets.add.errorGeneric') })
      }
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={() => !loading && onClose()} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="ajouter-secret-titre"
        className="relative w-full max-w-md bg-base-100 border border-base-300 rounded-box p-6 shadow-xl"
      >
        <h2 id="ajouter-secret-titre" className="text-lg font-bold mb-1">
          {t('secrets.add.title')}
        </h2>
        <p className="text-sm text-base-content/60 mb-6">{t('secrets.add.subtitle')}</p>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
          <fieldset>
            <legend className="block text-xs font-semibold mb-1.5">{t('secrets.add.env')}</legend>
            <div className="flex gap-1 p-1 bg-base-200 border border-base-300 rounded-box">
              {ENVIRONMENTS.map((env) => {
                const allowed = allowedEnvs.includes(env)
                const selected = form.env === env
                return (
                  <label
                    key={env}
                    title={allowed ? undefined : t('secrets.add.envForbidden')}
                    className={[
                      'flex-1 text-center py-2 text-xs font-bold tracking-wider rounded-field transition-colors',
                      allowed ? 'cursor-pointer' : 'cursor-not-allowed opacity-40',
                      selected ? 'bg-primary text-primary-content' : 'text-base-content/60',
                      allowed && !selected ? 'hover:text-base-content' : '',
                    ].join(' ')}
                  >
                    <input
                      type="radio"
                      name="env"
                      value={env}
                      checked={selected}
                      disabled={!allowed}
                      onChange={handleChange}
                      className="sr-only"
                    />
                    {env}
                  </label>
                )
              })}
            </div>
            {role === 'DEVELOPPEUR' && (
              <p className="text-xs text-base-content/50 mt-1.5">{t('secrets.add.devNoProd')}</p>
            )}
          </fieldset>

          <div>
            <label htmlFor="secret-nom" className="block text-xs font-semibold mb-1.5">
              {t('secrets.add.name')}
            </label>
            <input
              id="secret-nom"
              name="nom"
              type="text"
              autoFocus
              autoComplete="off"
              maxLength={MAX_NAME_LENGTH}
              value={form.nom}
              onChange={handleChange}
              placeholder="DATABASE_URL"
              aria-invalid={!!errors.nom}
              aria-describedby={errors.nom ? 'secret-nom-erreur' : undefined}
              className={inputClass}
            />
            {errors.nom && (
              <p id="secret-nom-erreur" className="text-error text-xs mt-1.5">
                {errors.nom}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="secret-valeur" className="block text-xs font-semibold mb-1.5">
              {t('secrets.add.value')}
            </label>
            <PasswordInput
              id="secret-valeur"
              name="valeur"
              value={form.valeur}
              onChange={handleChange}
              placeholder={t('secrets.add.valuePlaceholder')}
            />
            {errors.valeur ? (
              <p className="text-error text-xs mt-1.5">{errors.valeur}</p>
            ) : (
              <p className="text-xs text-base-content/50 mt-1.5">{t('secrets.add.valueHint')}</p>
            )}
          </div>

          {errors.form && <p className="text-error text-xs">{errors.form}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} disabled={loading} className="btn btn-ghost btn-sm">
              {t('secrets.add.cancel')}
            </button>
            <button type="submit" disabled={loading} className="btn btn-primary btn-sm px-5">
              {loading ? t('secrets.add.submitting') : t('secrets.add.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
