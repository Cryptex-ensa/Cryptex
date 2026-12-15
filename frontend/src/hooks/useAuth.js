import { useState, useCallback } from 'react'

const TOKEN_KEY = 'cryptex-token'

export function useAuth() {
  const [isAuthenticated, setIsAuthenticated] = useState(
    () => !!localStorage.getItem(TOKEN_KEY)
  )

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY)
    setIsAuthenticated(false)
  }, [])

  return { isAuthenticated, logout }
}