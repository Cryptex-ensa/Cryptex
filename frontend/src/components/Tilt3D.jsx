import { useRef } from 'react'

/**
 * Incline son contenu vers la souris (effet 3D).
 * Désactivé au toucher et si l'utilisateur a demandé moins d'animations.
 */
export default function Tilt3D({ children, max = 10, className = '' }) {
  const ref = useRef(null)

  const reduced = () =>
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  function handleMove(event) {
    const el = ref.current
    if (!el || event.pointerType === 'touch' || reduced()) return
    const rect = el.getBoundingClientRect()
    const x = (event.clientX - rect.left) / rect.width - 0.5
    const y = (event.clientY - rect.top) / rect.height - 0.5
    el.style.setProperty('--ry', `${(x * max * 2).toFixed(2)}deg`)
    el.style.setProperty('--rx', `${(-y * max * 2).toFixed(2)}deg`)
  }

  function handleLeave() {
    const el = ref.current
    if (!el) return
    el.style.setProperty('--rx', '0deg')
    el.style.setProperty('--ry', '0deg')
  }

  return (
    <div className={`scene-3d ${className}`}>
      <div
        ref={ref}
        data-testid="tilt-3d"
        className="tilt-3d w-full h-full"
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
      >
        {children}
      </div>
    </div>
  )
}
