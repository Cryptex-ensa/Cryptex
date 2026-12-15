export default function MarqueeStrip({ items }) {
  return (
    <div className="relative w-full overflow-hidden border-y border-base-300 bg-base-200/60 py-4">
      {/* fondus sur les bords pour que le défilement ne coupe pas net */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-base-200 to-transparent z-10" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-base-200 to-transparent z-10" />

      <div className="flex w-max gap-10 animate-marquee">
        {/* on duplique la liste une fois pour boucler sans saut visible */}
        {[...items, ...items].map((item, i) => (
          <span
            key={i}
            className="flex items-center gap-2 font-mono text-xs text-base-content/50 whitespace-nowrap"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-accent shrink-0" />
            {item}
          </span>
        ))}
      </div>
    </div>
  )
}