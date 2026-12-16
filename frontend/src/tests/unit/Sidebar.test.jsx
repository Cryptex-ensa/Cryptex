import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import Sidebar from '../../components/Sidebar'

function renderSidebar(props = {}) {
  const handlers = {
    onToggleCollapsed: vi.fn(),
    onCloseMobile: vi.fn(),
  }
  render(
    <MemoryRouter initialEntries={['/projets']}>
      <Sidebar collapsed={false} mobileOpen={false} {...handlers} {...props} />
    </MemoryRouter>
  )
  return handlers
}

beforeEach(async () => {
  await i18n.changeLanguage('fr')
})

describe('Sidebar', () => {
  it('affiche le lien Projets avec son libellé quand elle est dépliée', () => {
    renderSidebar()
    const link = screen.getByRole('link', { name: /projets/i })
    expect(link).toHaveAttribute('href', '/projets')
    expect(link).toHaveTextContent('Projets')
    expect(screen.getByText('CRYPTEX')).toBeInTheDocument()
  })

  it('masque les libellés quand elle est réduite mais garde un nom accessible', () => {
    renderSidebar({ collapsed: true })
    const link = screen.getByRole('link', { name: /projets/i })
    expect(link).not.toHaveTextContent('Projets')
    expect(link).toHaveAttribute('title', 'Projets')
    expect(screen.queryByText('CRYPTEX')).not.toBeInTheDocument()
  })

  it('la flèche indique son état et appelle onToggleCollapsed', async () => {
    const { onToggleCollapsed } = renderSidebar()
    const arrow = screen.getByRole('button', { name: /réduire le menu/i })
    expect(arrow).toHaveAttribute('aria-expanded', 'true')

    await userEvent.click(arrow)
    expect(onToggleCollapsed).toHaveBeenCalledTimes(1)
  })

  it('la flèche propose d’agrandir quand la barre est réduite', () => {
    renderSidebar({ collapsed: true })
    expect(screen.getByRole('button', { name: /agrandir le menu/i })).toHaveAttribute(
      'aria-expanded',
      'false'
    )
  })

  it("n'affiche pas le fond sombre quand le tiroir mobile est fermé", () => {
    renderSidebar()
    expect(screen.queryByTestId('sidebar-overlay')).not.toBeInTheDocument()
  })

  it('ferme le tiroir mobile avec le bouton fermer, le fond sombre ou Échap', async () => {
    const user = userEvent.setup()
    const { onCloseMobile } = renderSidebar({ mobileOpen: true })

    await user.click(screen.getByRole('button', { name: /fermer le menu/i }))
    await user.click(screen.getByTestId('sidebar-overlay'))
    await user.keyboard('{Escape}')

    expect(onCloseMobile).toHaveBeenCalledTimes(3)
  })

  it('ferme le tiroir mobile quand on clique sur un lien', async () => {
    const { onCloseMobile } = renderSidebar({ mobileOpen: true })
    await userEvent.click(screen.getByRole('link', { name: /projets/i }))
    expect(onCloseMobile).toHaveBeenCalled()
  })

  it('affiche les libellés dans le tiroir mobile même si la barre est réduite', () => {
    renderSidebar({ collapsed: true, mobileOpen: true })
    expect(screen.getByRole('link', { name: /projets/i })).toHaveTextContent('Projets')
  })
})
