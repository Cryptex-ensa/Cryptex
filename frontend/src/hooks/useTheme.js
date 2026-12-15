import { useEffect, useState } from 'react'

const STORAGE_KEY = 'cryptex-theme'

export function useTheme() {
  const [theme, setTheme] = useState(
    () => localStorage.getItem(STORAGE_KEY) || 'cryptexdark'
  )

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem(STORAGE_KEY, theme)
  }, [theme])

  const toggleTheme = () =>
    setTheme((t) => (t === 'cryptexdark' ? 'cryptexlight' : 'cryptexdark'))

  return { theme, toggleTheme }
}