/** Cube décoratif en 3D (CSS pur), avec un cadenas sur chaque face. */
const LOCK = (
  <svg width="40%" height="40%" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
)

export default function Cube3D({ size = 64, className = '' }) {
  return (
    <div aria-hidden="true" className={`scene-3d pointer-events-none ${className}`}>
      <div className="cube-3d" style={{ '--size': `${size}px` }}>
        {Array.from({ length: 6 }, (_, i) => (
          <span key={i} className="rounded-md">{LOCK}</span>
        ))}
      </div>
    </div>
  )
}
