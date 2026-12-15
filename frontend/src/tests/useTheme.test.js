import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useTheme } from '../hooks/useTheme'

describe('useTheme', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-theme')
  })

  it('utilise cryptexdark par défaut quand rien n’est stocké', () => {
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('cryptexdark')
  })

  it('reprend le thème stocké en localStorage s’il existe', () => {
    localStorage.setItem('cryptex-theme', 'cryptexlight')
    const { result } = renderHook(() => useTheme())
    expect(result.current.theme).toBe('cryptexlight')
  })

  it('bascule de dark vers light et persiste en localStorage', () => {
    const { result } = renderHook(() => useTheme())

    act(() => result.current.toggleTheme())

    expect(result.current.theme).toBe('cryptexlight')
    expect(localStorage.getItem('cryptex-theme')).toBe('cryptexlight')
    expect(document.documentElement.getAttribute('data-theme')).toBe('cryptexlight')
  })

  it('bascule de light vers dark si on appelle toggleTheme deux fois', () => {
    const { result } = renderHook(() => useTheme())

    act(() => result.current.toggleTheme())
    act(() => result.current.toggleTheme())

    expect(result.current.theme).toBe('cryptexdark')
    expect(localStorage.getItem('cryptex-theme')).toBe('cryptexdark')
  })

  it('applique l’attribut data-theme sur le document dès le montage', () => {
    renderHook(() => useTheme())
    expect(document.documentElement.getAttribute('data-theme')).toBe('cryptexdark')
  })
})