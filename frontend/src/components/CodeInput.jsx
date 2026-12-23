import { cleanCode } from '../services/twoFactor'

/** Champ pour un code à 6 chiffres d'application d'authentification. */
export default function CodeInput({ id, value, onChange, autoFocus = false, invalid = false, describedBy }) {
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="\d{6}"
      maxLength={7}
      autoFocus={autoFocus}
      value={value}
      onChange={(e) => onChange(cleanCode(e.target.value))}
      placeholder="123456"
      aria-invalid={invalid}
      aria-describedby={describedBy}
      className="w-full px-3.5 py-3 bg-base-200 border border-base-300 text-base-content text-xl font-mono tracking-[0.5em] text-center placeholder:text-base-content/25 placeholder:tracking-[0.5em] focus:outline-none focus:border-primary transition-colors rounded-field"
    />
  )
}
