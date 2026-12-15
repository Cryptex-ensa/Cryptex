export default function DataChip({ children, className = '' }) {
  return (
    <div
      className={`absolute px-3 py-1.5 rounded-field bg-base-200/90 border border-base-300 backdrop-blur-sm font-mono text-xs text-accent shadow-lg whitespace-nowrap ${className}`}
    >
      {children}
    </div>
  )
}