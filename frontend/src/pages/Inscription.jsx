import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import AuthLayout from '../components/AuthLayout'
import PasswordInput from '../components/PasswordInput'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

const inputClass =
  'w-full px-3.5 py-3 bg-base-200 border border-base-300 text-base-content text-sm ' +
  'placeholder:text-base-content/40 focus:outline-none focus:border-primary transition-colors rounded-field'

export default function Inscription() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [form, setForm] = useState({ nom: '', email: '', motDePasse: '', confirmation: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (Array.from(form.motDePasse).length < 12) {
      setError(t('register.errorMinLength'))
      return
    }
    if (form.motDePasse !== form.confirmation) {
      setError(t('register.errorMismatch'))
      return
    }

    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nom: form.nom, email: form.email, motDePasse: form.motDePasse }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error?.message || t('register.errorGeneric'))
      }
      navigate('/connexion')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthLayout title={t('register.title')} subtitle={t('register.subtitle')}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div>
          <label htmlFor="nom" className="block text-xs font-semibold mb-1.5">
            {t('register.name')}
          </label>
          <input
            id="nom"
            name="nom"
            type="text"
            required
            maxLength={120}
            value={form.nom}
            onChange={handleChange}
            placeholder={t('register.namePlaceholder')}
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="email" className="block text-xs font-semibold mb-1.5">
            {t('register.email')}
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            value={form.email}
            onChange={handleChange}
            placeholder="vous@equipe.com"
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="motDePasse" className="block text-xs font-semibold mb-1.5">
            {t('register.password')}
          </label>
          <PasswordInput
            id="motDePasse"
            name="motDePasse"
            required
            value={form.motDePasse}
            onChange={handleChange}
            placeholder={t('register.passwordPlaceholder')}
          />
        </div>

        <div>
          <label htmlFor="confirmation" className="block text-xs font-semibold mb-1.5">
            {t('register.confirmPassword')}
          </label>
          <PasswordInput
            id="confirmation"
            name="confirmation"
            required
            value={form.confirmation}
            onChange={handleChange}
            placeholder={t('register.confirmPlaceholder')}
          />
        </div>

        {error && <p className="text-error text-xs">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 bg-primary text-primary-content text-sm font-bold tracking-wide rounded-field hover:brightness-110 transition disabled:opacity-60"
        >
          {loading ? t('register.submitting') : t('register.submit')}
        </button>
      </form>

      <p className="text-center text-sm text-base-content/60 mt-6">
        {t('register.haveAccount')}{' '}
        <Link to="/connexion" className="text-primary font-medium">
          {t('register.loginLink')}
        </Link>
      </p>
    </AuthLayout>
  )
}