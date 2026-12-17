import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { REVEAL_DURATION_MS, canEditSecret, canRevealSecret, revealSecret } from '../services/secrets'

const iconButton =
  'btn btn-ghost btn-sm btn-square text-base-content/60 hover:text-base-content disabled:opacity-40'

function Icon({ d, children }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d && <path d={d} />}
      {children}
    </svg>
  )
}

const EyeIcon = () => (
  <Icon d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z">
    <circle cx="12" cy="12" r="3" />
  </Icon>
)
const EyeOffIcon = () => (
  <Icon d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22" />
)
const PencilIcon = () => <Icon d="M12 20h9M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
const TrashIcon = () => <Icon d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6" />
const CopyIcon = () => (
  <Icon d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1">
    <rect x="9" y="9" width="13" height="13" rx="2" />
  </Icon>
)
const KeyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-base-content/40" aria-hidden="true">
    <circle cx="7.5" cy="15.5" r="4.5" />
    <path d="M10.7 12.3L21 2M16 7l3 3M19 4l2 2" />
  </svg>
)
const LockIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 018 0v4" />
  </svg>
)

export default function SecretRow({ projectId, secret, env, role, onEdit, onDelete, onUnauthorized, onNotFound }) {
  const { t, i18n } = useTranslation()
  const [valeur, setValeur] = useState(null)
  const [revealing, setRevealing] = useState(false)
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)

  // La valeur révélée est masquée automatiquement.
  useEffect(() => {
    if (valeur === null) return
    const timer = setTimeout(() => setValeur(null), REVEAL_DURATION_MS)
    return () => clearTimeout(timer)
  }, [valeur])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const date = secret.modifieLe
    ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' }).format(
        new Date(secret.modifieLe)
      )
    : null

  const handleReveal = async () => {
    if (valeur !== null) {
      setValeur(null)
      return
    }
    setError('')
    setRevealing(true)
    try {
      const data = await revealSecret(projectId, secret.id)
      setValeur(data.valeur)
    } catch (err) {
      if (err.status === 401) return onUnauthorized()
      if (err.status === 404) return onNotFound()
      setError(err.status === 403 ? t('secrets.reveal.errorForbidden') : err.message || t('secrets.reveal.errorGeneric'))
    } finally {
      setRevealing(false)
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(valeur)
      setCopied(true)
    } catch {
      setError(t('secrets.reveal.errorCopy'))
    }
  }

  const canReveal = canRevealSecret(role)
  const canEdit = canEditSecret(role, env)
  const isRevealed = valeur !== null

  return (
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <KeyIcon />
          <span className="font-mono text-sm font-semibold truncate" title={secret.nom}>
            {secret.nom}
          </span>
          {date && (
            <span
              className="px-2 py-0.5 rounded-field bg-warning/15 text-warning text-[10px] font-bold tracking-wider whitespace-nowrap"
              title={date}
            >
              {t('secrets.recentlyModified')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {!isRevealed && (
            <span className="inline-flex items-center gap-1.5 text-xs text-base-content/50 mr-2">
              <LockIcon />
              {t('secrets.encryptedValue')}
            </span>
          )}
          {canReveal && (
            <button
              type="button"
              onClick={handleReveal}
              disabled={revealing}
              aria-pressed={isRevealed}
              aria-label={t(isRevealed ? 'secrets.reveal.hide' : 'secrets.reveal.show', { nom: secret.nom })}
              title={t(isRevealed ? 'secrets.reveal.hide' : 'secrets.reveal.show', { nom: secret.nom })}
              className={iconButton}
            >
              {isRevealed ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          )}
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => onEdit(secret)}
                aria-label={t('secrets.edit.action', { nom: secret.nom })}
                title={t('secrets.edit.action', { nom: secret.nom })}
                className={iconButton}
              >
                <PencilIcon />
              </button>
              <button
                type="button"
                onClick={() => onDelete(secret)}
                aria-label={t('secrets.delete.action', { nom: secret.nom })}
                title={t('secrets.delete.action', { nom: secret.nom })}
                className={`${iconButton} hover:!text-error`}
              >
                <TrashIcon />
              </button>
            </>
          )}
        </div>
      </div>

      {isRevealed && (
        <div className="mt-2 ml-7 flex items-center gap-2">
          <code
            aria-label={t('secrets.reveal.valueLabel', { nom: secret.nom })}
            className="flex-1 min-w-0 px-3 py-2 rounded-field bg-base-200 border border-base-300 font-mono text-sm break-all"
          >
            {valeur}
          </code>
          <button type="button" onClick={handleCopy} className="btn btn-ghost btn-sm gap-1.5">
            <CopyIcon />
            {copied ? t('secrets.reveal.copied') : t('secrets.reveal.copy')}
          </button>
        </div>
      )}
      {isRevealed && (
        <p className="mt-1 ml-7 text-[11px] text-base-content/40">
          {t('secrets.reveal.autoHide', { seconds: REVEAL_DURATION_MS / 1000 })}
        </p>
      )}

      {error && (
        <p role="alert" className="mt-2 ml-7 text-error text-xs">
          {error}
        </p>
      )}
    </li>
  )
}
