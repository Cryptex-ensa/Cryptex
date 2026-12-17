import { useEffect, useId } from 'react'

/** Fenêtre modale : fond sombre, fermeture par Échap ou clic à l'extérieur (sauf pendant un envoi). */
export default function Modal({ title, subtitle, busy = false, onClose, role = 'dialog', children }) {
  const titleId = useId()

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, busy])

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div data-testid="modal-overlay" className="absolute inset-0 bg-black/60" onClick={() => !busy && onClose()} />
      <div
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative w-full max-w-md bg-base-100 border border-base-300 rounded-box p-6 shadow-xl"
      >
        <h2 id={titleId} className="text-lg font-bold mb-1">
          {title}
        </h2>
        {subtitle && <p className="text-sm text-base-content/60 mb-6">{subtitle}</p>}
        {children}
      </div>
    </div>
  )
}
