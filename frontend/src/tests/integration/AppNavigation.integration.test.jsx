import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import App from '../../App'

// Tests d'intégration : l'application complète (routes + pages + layout + services),
// seul l'appel réseau (fetch) est simulé.

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function renderApp(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  )
}

const sidebar = () => document.getElementById('app-sidebar')

beforeEach(async () => {
  vi.resetAllMocks()
  localStorage.clear()
  await i18n.changeLanguage('fr')
})

describe('Navigation dans l’application', () => {
  it('un visiteur non connecté qui ouvre /projets arrive sur la connexion', () => {
    renderApp('/projets')
    expect(screen.getByRole('heading', { name: /content de vous revoir/i })).toBeInTheDocument()
  })

  it('la connexion mène à « Vos projets » avec les projets de l’utilisateur', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, { jeton: 'jwt-e2e' }))
      .mockResolvedValueOnce(jsonResponse(200, [{ id: '1', nom: 'API Paiement', role: 'ADMIN' }]))

    renderApp('/connexion')
    const user = userEvent.setup()
    await user.type(screen.getByLabelText(/adresse e-mail/i), 'hiba@test.loc')
    await user.type(screen.getByLabelText('Mot de passe', { exact: true }), 'MotDePasse123!')
    await user.click(screen.getByRole('button', { name: /déverrouiller/i }))

    expect(await screen.findByRole('heading', { name: /vos projets/i })).toBeInTheDocument()
    expect(await screen.findByText('API Paiement')).toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      expect.stringContaining('/projects'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer jwt-e2e' }),
      })
    )
  })

  it('la barre de gauche se réduit avec la flèche et le choix reste après rechargement', async () => {
    localStorage.setItem('cryptex-token', 'jwt')
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, []))
    const user = userEvent.setup()

    const { unmount } = renderApp('/projets')
    const nav = within(sidebar())
    expect(nav.getByRole('link', { name: /projets/i })).toHaveTextContent('Projets')

    await user.click(screen.getByRole('button', { name: /réduire le menu/i }))
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true')
    expect(nav.getByRole('link', { name: /projets/i })).not.toHaveTextContent('Projets')

    unmount()
    renderApp('/projets')
    expect(sidebar()).toHaveAttribute('data-collapsed', 'true')
    expect(screen.getByRole('button', { name: /agrandir le menu/i })).toBeInTheDocument()
  })

  it('le hamburger ouvre le menu mobile et un clic sur un lien le referme', async () => {
    localStorage.setItem('cryptex-token', 'jwt')
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, []))
    const user = userEvent.setup()
    renderApp('/projets')

    const burger = screen.getByRole('button', { name: /ouvrir le menu/i })
    expect(sidebar().className).toContain('-translate-x-full')

    await user.click(burger)
    expect(burger).toHaveAttribute('aria-expanded', 'true')
    expect(sidebar().className).not.toContain('-translate-x-full')
    expect(screen.getByTestId('sidebar-overlay')).toBeInTheDocument()

    await user.click(within(sidebar()).getByRole('link', { name: /projets/i }))
    expect(burger).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByTestId('sidebar-overlay')).not.toBeInTheDocument()
  })

  it('la déconnexion depuis la barre du haut ramène à la connexion', async () => {
    localStorage.setItem('cryptex-token', 'jwt')
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, []))
    const user = userEvent.setup()
    renderApp('/projets')

    await user.click(screen.getByRole('button', { name: /se déconnecter/i }))

    expect(await screen.findByRole('heading', { name: /content de vous revoir/i })).toBeInTheDocument()
    expect(localStorage.getItem('cryptex-token')).toBeNull()
  })

  it('créer un projet depuis la page le rend visible dans la liste', async () => {
    localStorage.setItem('cryptex-token', 'jwt')
    const store = [{ id: '1', nom: 'Ancien', role: 'LECTEUR' }]
    globalThis.fetch = vi.fn(async (_input, options = {}) => {
      if (options.method === 'POST') {
        const created = { id: '2', nom: JSON.parse(options.body).nom, role: 'ADMIN' }
        store.unshift(created)
        return jsonResponse(201, created)
      }
      return jsonResponse(200, [...store])
    })
    const user = userEvent.setup()
    renderApp('/projets')
    const main = within(screen.getByRole('main'))

    await main.findByRole('heading', { name: 'Ancien' })
    await user.click(screen.getByRole('button', { name: /créer un projet/i }))
    await user.type(screen.getByLabelText(/nom du projet/i), 'Nouveau projet')
    await user.click(screen.getByRole('button', { name: /^créer$/i }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const titles = main.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(titles).toEqual(['Nouveau projet', 'Ancien'])

    const sidebarList = await screen.findByRole('list', { name: /mes projets/i })
    await waitFor(() =>
      expect(within(sidebarList).getAllByRole('link').map((a) => a.textContent)).toEqual([
        expect.stringContaining('Nouveau projet'),
        expect.stringContaining('Ancien'),
      ])
    )
  })

  it('la barre latérale liste les projets et met en avant celui qui est ouvert', async () => {
    localStorage.setItem('cryptex-token', 'jwt')
    globalThis.fetch = vi.fn(async (input) => {
      const { pathname } = new URL(input)
      if (pathname === '/projects') {
        return jsonResponse(200, [
          { id: 'a', nom: 'API Paiement', role: 'ADMIN' },
          { id: 'b', nom: 'Site Buzz', role: 'LECTEUR' },
        ])
      }
      return jsonResponse(200, { role: 'LECTEUR', secrets: [] })
    })
    const user = userEvent.setup()
    renderApp('/projets')

    const listBefore = await screen.findByRole('list', { name: /mes projets/i })
    await user.click(within(listBefore).getByRole('link', { name: /site buzz/i }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Site Buzz' })).toBeInTheDocument()
    // la page projet a sa propre mise en page : on relit la liste de la barre
    const sidebarList = await screen.findByRole('list', { name: /mes projets/i })
    expect(within(sidebarList).getByRole('link', { name: /site buzz/i })).toHaveAttribute('aria-current', 'page')
    expect(within(sidebarList).getByRole('link', { name: /api paiement/i })).not.toHaveAttribute('aria-current')
    expect(within(sidebar()).getByRole('link', { name: /^projets$/i })).not.toHaveAttribute('aria-current')
  })

  it('barre réduite : les projets restent accessibles par leurs initiales', async () => {
    localStorage.setItem('cryptex-token', 'jwt')
    localStorage.setItem('cryptex-sidebar-collapsed', 'true')
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, [{ id: 'a', nom: 'API Paiement', role: 'ADMIN' }]))
    renderApp('/projets')

    const sidebarList = await screen.findByRole('list', { name: /mes projets/i })
    const link = within(sidebarList).getByRole('link', { name: 'API Paiement' })
    expect(link).toHaveTextContent('AP')
    expect(link).not.toHaveTextContent('API Paiement')
  })
})
