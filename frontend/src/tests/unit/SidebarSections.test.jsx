import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import Sidebar from '../../components/Sidebar'

vi.mock('../../hooks/useMyProjects', () => ({
  useMyProjects: () => [
    { id: 'p1', nom: 'API Paiement', role: 'ADMIN' },
    { id: 'p2', nom: 'Mobile', role: 'LECTEUR' },
  ],
}))

function renderAt(path, props = {}) {
  const handlers = { onToggleCollapsed: vi.fn(), onCloseMobile: vi.fn() }
  render(
    <MemoryRouter initialEntries={[path]}>
      <Sidebar collapsed={false} mobileOpen={false} {...handlers} {...props} />
    </MemoryRouter>
  )
  return handlers
}

const sections = (nom) => screen.queryByRole('list', { name: `Sections du projet ${nom}` })

beforeEach(async () => {
  await i18n.changeLanguage('fr')
})

describe('Sidebar – sections du projet ouvert', () => {
  it("n'affiche aucune section sur la liste des projets", () => {
    renderAt('/projets')
    expect(sections('API Paiement')).toBeNull()
    expect(sections('Mobile')).toBeNull()
  })

  it('affiche Secrets et Membres sous le projet ouvert uniquement, Secrets actif', () => {
    renderAt('/projets/p1')
    const list = within(sections('API Paiement'))
    expect(list.getByRole('link', { name: 'Secrets' })).toHaveAttribute('href', '/projets/p1')
    expect(list.getByRole('link', { name: 'Membres' })).toHaveAttribute('href', '/projets/p1/membres')
    expect(list.getByRole('link', { name: 'Secrets' })).toHaveAttribute('aria-current', 'page')
    expect(list.getByRole('link', { name: 'Membres' })).not.toHaveAttribute('aria-current')
    expect(sections('Mobile')).toBeNull()
  })

  it('sur la page Membres, Membres est actif et le projet reste mis en évidence', () => {
    renderAt('/projets/p1/membres')
    const list = within(sections('API Paiement'))
    expect(list.getByRole('link', { name: 'Membres' })).toHaveAttribute('aria-current', 'page')
    expect(list.getByRole('link', { name: 'Secrets' })).not.toHaveAttribute('aria-current')
    expect(screen.getByRole('link', { name: 'API Paiement' })).toHaveClass('text-primary')
  })

  it('masque les sections quand la barre est réduite', () => {
    renderAt('/projets/p1', { collapsed: true })
    expect(sections('API Paiement')).toBeNull()
  })

  it('les affiche dans le tiroir mobile et le ferme au clic', async () => {
    const { onCloseMobile } = renderAt('/projets/p1', { collapsed: true, mobileOpen: true })
    await userEvent.click(within(sections('API Paiement')).getByRole('link', { name: 'Membres' }))
    expect(onCloseMobile).toHaveBeenCalled()
  })
})
