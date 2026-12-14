export default function RadarIllustration() {
  return (
    <svg viewBox="0 0 400 400" className="w-full h-full">
      <g className="text-base-300" stroke="currentColor" fill="none">
        <circle cx="200" cy="200" r="190" strokeWidth="1" opacity="0.5" />
        <circle cx="200" cy="200" r="130" strokeWidth="1" opacity="0.35" />
        <circle cx="200" cy="200" r="70" strokeWidth="1" opacity="0.25" />
        {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
          const rad = (deg * Math.PI) / 180
          const x = 200 + 190 * Math.cos(rad)
          const y = 200 + 190 * Math.sin(rad)
          return <line key={deg} x1="200" y1="200" x2={x} y2={y} strokeWidth="1" opacity="0.3" />
        })}
      </g>

      <g className="animate-[spin_8s_linear_infinite]" style={{ transformOrigin: '200px 200px' }}>
        <line x1="200" y1="200" x2="370" y2="200" stroke="var(--color-primary)" strokeWidth="2" strokeOpacity="0.7" />
        <circle cx="370" cy="200" r="16" fill="var(--color-primary)" opacity="0.25" />
        <circle cx="370" cy="200" r="8" fill="var(--color-primary)" />
      </g>
    </svg>
  )
}