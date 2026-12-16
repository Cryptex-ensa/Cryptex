import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import AppTopbar from '../../components/AppTopbar'

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

function renderTopbar(props = {}) {
  const onOpenMobile = vi.fn()
  render(
    <MemoryRouter>
      <AppTopbar mobileOpen={false} onOpenMobile={onOpenMobile} {...props} />
    </MemoryRouter>
  )
  return { onOpenMobile }
}

beforeEach(async () => {
  vi.resetAllMocks()
  localStorage.clear()
  await i18n.changeLanguage('fr')
})

describe('AppTopbar', () => {
  it('affiche la langue, le thème et la déconnexion', () => {
    renderTopbar()
    expect(screen.getByRole('button', { name: /changer de langue/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /changer de thème/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /se déconnecter/i })).toBeInTheDocument()
  })

  it('le hamburger ouvre le menu mobile', async () => {
    const { onOpenMobile } = renderTopbar()
    const burger = screen.getByRole('button', { name: /ouvrir le menu/i })
    expect(burger).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(burger)
    expect(onOpenMobile).toHaveBeenCalledTimes(1)
  })

  it('le hamburger indique que le menu est ouvert', () => {
    renderTopbar({ mobileOpen: true })
    expect(screen.getByRole('button', { name: /ouvrir le menu/i })).toHaveAttribute(
      'aria-expanded',
      'true'
    )
  })

  it('la déconnexion supprime le jeton et redirige vers /connexion', async () => {
    localStorage.setItem('cryptex-token', 'jwt')
    renderTopbar()

    await userEvent.click(screen.getByRole('button', { name: /se déconnecter/i }))

    expect(localStorage.getItem('cryptex-token')).toBeNull()
    expect(mockNavigate).toHaveBeenCalledWith('/connexion')
  })
})
