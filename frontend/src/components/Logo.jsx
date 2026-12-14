export default function Logo({ size = 'md', showText = true }) {
  const sizes = {
    sm: { box: 'w-9 h-9', icon: 18, text: 'text-lg' },
    md: { box: 'w-10 h-10', icon: 20, text: 'text-xl' },
    lg: { box: 'w-12 h-12', icon: 24, text: 'text-2xl sm:text-4xl' },
  }
  const { box, icon, text } = sizes[size] || sizes.md

  return (
    <div className="flex items-center gap-3">
      <div className={`${box} rounded-xl bg-primary flex items-center justify-center shrink-0`}>
        <svg width={icon} height={icon} viewBox="0 0 24 24" fill="none">
          <path
            d="M12 2a5 5 0 00-5 5v3H6a2 2 0 00-2 2v8a2 2 0 002 2h12a2 2 0 002-2v-8a2 2 0 00-2-2h-1V7a5 5 0 00-5-5zm0 2a3 3 0 013 3v3H9V7a3 3 0 013-3zm0 9a2 2 0 110 4 2 2 0 010-4z"
            className="fill-primary-content"
          />
        </svg>
      </div>
      {showText && <span className={`${text} font-bold tracking-wide`}>CRYPTEX</span>}
    </div>
  )
}