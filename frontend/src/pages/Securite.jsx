import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import QRCode from 'qrcode'
import AppLayout from '../components/AppLayout'
import CodeInput from '../components/CodeInput'
import { useAuth } from '../hooks/useAuth'
import {
  disableTwoFactor, enableTwoFactor, fetchTwoFactorStatus, setupTwoFactor,
} from '../services/twoFactor'

function ShieldIcon({ active }) {
  return (
    <span
      aria-hidden="true"
      className={`w-11 h-11 shrink-0 rounded-box grid place-items-center ${active ? 'bg-success/15 text-success' : 'bg-base-300 text-base-content/60'}`}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        {active && <path d="M9 12l2 2 4-4" />}
      </svg>
    </span>
  )
}

/** Clé affichée par groupes de 4 pour être recopiée sans erreur. */
const groupKey = (key) => key.replace(/(.{4})/g, '$1 ').trim()

export default function Securite() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { logout } = useAuth()

  const [status, setStatus] = useState('loading') // loading | inactive | active | error
  const [step, setStep] = useState('idle') // idle | setup | disable
  const [setup, setSetup] = useState(null) // { cle, qr }
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState(false)

  const handleUnauthorized = useCallback(() => {
    logout()
    navigate('/connexion')
  }, [logout, navigate])

  useEffect(() => {
    let cancelled = false
    fetchTwoFactorStatus()
      .then((data) => {
        if (!cancelled) setStatus(data.active ? 'active' : 'inactive')
      })
      .catch((err) => {
        if (cancelled) return
        if (err.status === 401) handleUnauthorized()
        else setStatus('error')
      })
    return () => {
      cancelled = true
    }
  }, [handleUnauthorized])

  const fail = (err, fallback) => {
    if (err.status === 401) return handleUnauthorized()
    if (err.status === 429) setError(t('security.errorTooMany'))
    else if (err.status === 400) setError(t('security.errorCode'))
    else setError(fallback)
  }

  const startSetup = async () => {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const data = await setupTwoFactor()
      const qr = await QRCode.toDataURL(data.otpauthUrl, { margin: 1, width: 192 })
      setSetup({ cle: data.cle, qr })
      setCode('')
      setStep('setup')
    } catch (err) {
      if (err.status === 409) setStatus('active')
      else fail(err, t('security.errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  const confirm = async (e) => {
    e.preventDefault()
    if (code.length !== 6) return setError(t('security.errorCodeLength'))
    setError('')
    setBusy(true)
    try {
      if (step === 'setup') {
        await enableTwoFactor(code)
        setStatus('active')
        setNotice(t('security.enabled'))
      } else {
        await disableTwoFactor(code)
        setStatus('inactive')
        setNotice(t('security.disabled'))
      }
      setStep('idle')
      setSetup(null)
      setCode('')
    } catch (err) {
      fail(err, t('security.errorGeneric'))
    } finally {
      setBusy(false)
    }
  }

  const cancel = () => {
    setStep('idle')
    setSetup(null)
    setCode('')
    setError('')
  }

  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(setup.cle)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  const active = status === 'active'

  return (
    <AppLayout>
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl sm:text-3xl font-bold">{t('security.title')}</h1>
        <p className="text-sm text-base-content/60 mt-1 mb-8">{t('security.subtitle')}</p>

        {notice && (
          <p role="status" className="mb-6 px-4 py-3 rounded-field bg-success/10 text-success text-sm">
            {notice}
          </p>
        )}

        <section aria-labelledby="titre-2fa" className="bg-base-100 border border-base-300 rounded-box">
          <div className="flex flex-wrap items-start gap-4 p-5 sm:p-6">
            <ShieldIcon active={active} />
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h2 id="titre-2fa" className="font-semibold">{t('security.twoFactor')}</h2>
                {status !== 'loading' && status !== 'error' && (
                  <span
                    className={`px-2 py-0.5 rounded-field text-[10px] font-bold tracking-wider ${active ? 'bg-success/15 text-success' : 'bg-base-300 text-base-content/60'}`}
                  >
                    {active ? t('security.on') : t('security.off')}
                  </span>
                )}
              </div>
              <p className="text-sm text-base-content/60">{t('security.description')}</p>
              {status === 'loading' && <p className="text-sm text-base-content/50 mt-3">{t('security.loading')}</p>}
              {status === 'error' && <p className="text-sm text-error mt-3">{t('security.errorLoad')}</p>}
            </div>
            {step === 'idle' && status === 'inactive' && (
              <button type="button" onClick={startSetup} disabled={busy} className="btn btn-primary btn-sm h-10 px-5">
                {busy ? t('security.preparing') : t('security.enable')}
              </button>
            )}
            {step === 'idle' && active && (
              <button
                type="button"
                onClick={() => {
                  setNotice('')
                  setError('')
                  setCode('')
                  setStep('disable')
                }}
                className="btn btn-ghost btn-sm h-10 px-4 border border-base-300 text-error hover:bg-error/10"
              >
                {t('security.disable')}
              </button>
            )}
          </div>

          {step !== 'idle' && (
            <form onSubmit={confirm} noValidate className="border-t border-base-300 p-5 sm:p-6 flex flex-col gap-5">
              {step === 'setup' && setup && (
                <ol className="flex flex-col gap-5 text-sm">
                  <li>
                    <p className="font-semibold mb-1">{t('security.step1')}</p>
                    <p className="text-base-content/60">{t('security.step1Text')}</p>
                  </li>
                  <li>
                    <p className="font-semibold mb-3">{t('security.step2')}</p>
                    <div className="flex flex-wrap items-center gap-5">
                      <img
                        src={setup.qr}
                        alt={t('security.qrAlt')}
                        width="192"
                        height="192"
                        className="rounded-field bg-white p-2 border border-base-300"
                      />
                      <div className="min-w-0">
                        <p className="text-xs text-base-content/60 mb-1.5">{t('security.manualKey')}</p>
                        <code
                          aria-label={t('security.keyLabel')}
                          className="block font-mono text-sm tracking-wider break-all px-3 py-2 bg-base-200 border border-base-300 rounded-field"
                        >
                          {groupKey(setup.cle)}
                        </code>
                        <button type="button" onClick={copyKey} className="btn btn-ghost btn-xs mt-2">
                          {copied ? t('security.copied') : t('security.copy')}
                        </button>
                      </div>
                    </div>
                  </li>
                  <li>
                    <p className="font-semibold">{t('security.step3')}</p>
                  </li>
                </ol>
              )}

              {step === 'disable' && <p className="text-sm text-base-content/70">{t('security.disableText')}</p>}

              <div className="max-w-xs">
                <label htmlFor="code-2fa" className="block text-xs font-semibold mb-1.5">
                  {t('security.codeLabel')}
                </label>
                <CodeInput
                  id="code-2fa"
                  value={code}
                  onChange={setCode}
                  autoFocus={step === 'disable'}
                  invalid={!!error}
                  describedBy={error ? 'code-2fa-erreur' : undefined}
                />
                {error && (
                  <p id="code-2fa-erreur" role="alert" className="text-error text-xs mt-1.5">
                    {error}
                  </p>
                )}
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className={`btn btn-sm px-5 ${step === 'disable' ? 'btn-error' : 'btn-primary'}`}
                >
                  {busy
                    ? t('security.checking')
                    : step === 'disable'
                      ? t('security.confirmDisable')
                      : t('security.confirmEnable')}
                </button>
                <button type="button" onClick={cancel} disabled={busy} className="btn btn-ghost btn-sm">
                  {t('security.cancel')}
                </button>
              </div>
            </form>
          )}
        </section>
      </div>
    </AppLayout>
  )
}
