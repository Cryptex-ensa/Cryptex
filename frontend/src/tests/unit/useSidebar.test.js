import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useSidebar } from '../../hooks/useSidebar'

beforeEach(() => {
  localStorage.clear()
})

describe('useSidebar', () => {
  it('est déplié et le tiroir mobile fermé par défaut', () => {
    const { result } = renderHook(() => useSidebar())
    expect(result.current.collapsed).toBe(false)
    expect(result.current.mobileOpen).toBe(false)
  })

  it('réduit / agrandit la barre et mémorise le choix', () => {
    const { result } = renderHook(() => useSidebar())

    act(() => result.current.toggleCollapsed())
    expect(result.current.collapsed).toBe(true)
    expect(localStorage.getItem('cryptex-sidebar-collapsed')).toBe('true')

    act(() => result.current.toggleCollapsed())
    expect(result.current.collapsed).toBe(false)
    expect(localStorage.getItem('cryptex-sidebar-collapsed')).toBe('false')
  })

  it('reprend le choix mémorisé au chargement', () => {
    localStorage.setItem('cryptex-sidebar-collapsed', 'true')
    const { result } = renderHook(() => useSidebar())
    expect(result.current.collapsed).toBe(true)
  })

  it('ouvre et ferme le tiroir mobile', () => {
    const { result } = renderHook(() => useSidebar())

    act(() => result.current.openMobile())
    expect(result.current.mobileOpen).toBe(true)

    act(() => result.current.closeMobile())
    expect(result.current.mobileOpen).toBe(false)
  })
})
