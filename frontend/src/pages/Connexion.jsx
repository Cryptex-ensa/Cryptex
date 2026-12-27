import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import AuthLayout from '../components/AuthLayout'
import PasswordInput from '../components/PasswordInput'
import CodeInput from '../components/CodeInput'
import { verifyTwoFactor } from '../services/twoFactor'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000'

const inputClass =
  'w-full px-3.5 py-3 bg-base-200 border border-base-300 text-base-content text-sm ' +
  'placeholder:text-base-content/40 focus:outline-none focus:border-primary transition-colors rounded-field'

export default function Connexion() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [form, setForm] = useState({ email: '', motDePasse: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  // CRY-37 : après le mot de passe, jeton temporaire en attente du code de l'application
  const [challenge, setChallenge] = useState(null)
  const [code, setCode] = useState('')

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const res = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        throw new Error(data?.error?.message || t('login.errorGeneric'))
      }

      if (data.deuxFacteurs) {
        setChallenge(data.jetonTemporaire)
        setCode('')
        return
      }

      localStorage.setItem('cryptex-token', data.jeton)
      navigate('/projets')
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleCode = async (e) => {
    e.preventDefault()
    if (code.length !== 6) return setError(t('login.twoFactor.errorLength'))
    setError('')
    setLoading(true)
    try {
      const data = await verifyTwoFactor(challenge, code)
      localStorage.setItem('cryptex-token', data.jeton)
      navigate('/projets')
    } catch (err) {
      setCode('')
      if (err.status === 429) setError(t('login.twoFactor.errorTooMany'))
      else if (err.message.includes('Session')) {
        // jeton temporaire expiré (5 min) : retour au mot de passe
        setChallenge(null)
        setError(t('login.twoFactor.errorExpired'))
      } else setError(t('login.twoFactor.errorCode'))
      setLoading(false)
    }
  }

  const backToPassword = () => {
    setChallenge(null)
    setCode('')
    setError('')
    setForm((f) => ({ ...f, motDePasse: '' }))
  }

  if (challenge) {
    return (
      <AuthLayout title={t('login.twoFactor.title')} subtitle={t('login.twoFactor.subtitle')}>
        <form onSubmit={handleCode} noValidate className="flex flex-col gap-5">
          <div>
            <label htmlFor="code" className="block text-xs font-semibold mb-1.5">
              {t('login.twoFactor.code')}
            </label>
            <CodeInput
              id="code"
              value={code}
              onChange={setCode}
              autoFocus
              invalid={!!error}
              describedBy={error ? 'code-erreur' : 'code-aide'}
            />
            {error ? (
              <p id="code-erreur" role="alert" className="text-error text-xs mt-1.5">
                {error}
              </p>
            ) : (
              <p id="code-aide" className="text-xs text-base-content/50 mt-1.5">
                {t('login.twoFactor.hint')}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-primary text-primary-content text-sm font-bold tracking-wide rounded-field hover:brightness-110 transition disabled:opacity-60"
          >
            {loading ? t('login.twoFactor.submitting') : t('login.twoFactor.submit')}
          </button>
          <button type="button" onClick={backToPassword} className="text-sm text-base-content/60 hover:text-base-content">
            {t('login.twoFactor.back')}
          </button>
        </form>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout title={t('login.title')} subtitle={t('login.subtitle')}>
      <form onSubmit={handleSubmit} className="flex flex-col gap-5">
        <div>
          <label htmlFor="email" className="block text-xs font-semibold mb-1.5">
            {t('login.email')}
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
            {t('login.password')}
          </label>
          <PasswordInput
            id="motDePasse"
            name="motDePasse"
            required
            value={form.motDePasse}
            onChange={handleChange}
            placeholder="••••••••"
          />
          <div className="text-right mt-1.5">
            <button type="button" className="text-xs text-base-content/50 hover:text-base-content">
              {t('login.forgotPassword')}
            </button>
          </div>
        </div>

        {error && <p className="text-error text-xs">{error}</p>}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 bg-primary text-primary-content text-sm font-bold tracking-wide rounded-field hover:brightness-110 transition disabled:opacity-60"
        >
          {loading ? t('login.submitting') : t('login.submit')}
        </button>
      </form>

      <p className="text-center text-sm text-base-content/60 mt-6">
        {t('login.noAccount')}{' '}
        <Link to="/inscription" className="text-primary font-medium">
          {t('login.registerLink')}
        </Link>
      </p>
    </AuthLayout>
  )
}