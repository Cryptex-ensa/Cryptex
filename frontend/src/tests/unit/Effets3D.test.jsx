import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import Tilt3D from '../../components/Tilt3D'
import Cube3D from '../../components/Cube3D'

function mockReducedMotion(reduce) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: reduce })
}

// jsdom n'a pas PointerEvent : on fabrique l'événement avec ses coordonnées.
function pointer(el, type, { clientX = 0, clientY = 0, pointerType = 'mouse' } = {}) {
  const event = new MouseEvent(type, { bubbles: true, clientX, clientY })
  Object.defineProperty(event, 'pointerType', { value: pointerType })
  fireEvent(el, event)
}

function renderTilt(props = {}) {
  render(<Tilt3D {...props}><p>contenu</p></Tilt3D>)
  const el = screen.getByTestId('tilt-3d')
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 })
  return el
}

describe('Tilt3D', () => {
  afterEach(() => vi.restoreAllMocks())

  it('affiche son contenu', () => {
    mockReducedMotion(false)
    renderTilt()
    expect(screen.getByText('contenu')).toBeInTheDocument()
  })

  it('incline vers la souris puis revient à plat en sortant', () => {
    mockReducedMotion(false)
    const el = renderTilt({ max: 10 })
    pointer(el, 'pointermove', { clientX: 200, pointerType: 'mouse' })
    expect(el.style.getPropertyValue('--ry')).toBe('10.00deg')
    expect(el.style.getPropertyValue('--rx')).toBe('10.00deg')
    pointer(el, 'pointerout')
    expect(el.style.getPropertyValue('--ry')).toBe('0deg')
    expect(el.style.getPropertyValue('--rx')).toBe('0deg')
  })

  it("ne bouge pas si l'utilisateur demande moins d'animations", () => {
    mockReducedMotion(true)
    const el = renderTilt()
    pointer(el, 'pointermove', { clientX: 200, pointerType: 'mouse' })
    expect(el.style.getPropertyValue('--ry')).toBe('')
  })

  it('ne bouge pas au toucher', () => {
    mockReducedMotion(false)
    const el = renderTilt()
    pointer(el, 'pointermove', { clientX: 200, pointerType: 'touch' })
    expect(el.style.getPropertyValue('--ry')).toBe('')
  })
})

describe('Cube3D', () => {
  it('a six faces et reste invisible pour les lecteurs d’écran', () => {
    const { container } = render(<Cube3D size={40} />)
    expect(container.firstChild).toHaveAttribute('aria-hidden', 'true')
    expect(container.querySelectorAll('.cube-3d > span')).toHaveLength(6)
    expect(container.querySelector('.cube-3d').style.getPropertyValue('--size')).toBe('40px')
  })
})
