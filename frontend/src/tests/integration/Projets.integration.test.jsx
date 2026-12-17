import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { I18nextProvider } from 'react-i18next'
import i18n from '../../i18n'
import Projets from '../../pages/Projets'

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return { ...actual, useNavigate: () => mockNavigate }
})

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

// Faux serveur : répond selon la méthode et l'adresse, comme le vrai backend.
// La page ET la barre latérale appellent GET /projects.
function fakeServer({ projects = [], onCreate } = {}) {
  const store = [...projects]
  return vi.fn(async (input, options = {}) => {
    const method = options.method ?? 'GET'
    if (new URL(input).pathname !== '/projects') {
      return jsonResponse(404, { error: { message: 'Route introuvable.' } })
    }
    if (method === 'GET') return jsonResponse(200, [...store])
    const response = await onCreate(JSON.parse(options.body))
    if (response.ok) store.unshift(await response.json())
    return response
  })
}

const postCalls = () => globalThis.fetch.mock.calls.filter(([, o]) => o?.method === 'POST')

function renderProjets() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/projets']}>
        <Projets />
      </MemoryRouter>
    </I18nextProvider>
  )
}

const page = () => within(screen.getByRole('main'))
const sidebarProjects = () => screen.queryByRole('list', { name: /mes projets/i })

const openModal = async (user) => {
  await user.click(screen.getByRole('button', { name: /créer un projet/i }))
  return screen.getByRole('dialog')
}

beforeEach(async () => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', 'fake-jwt')
  await i18n.changeLanguage('fr')
})

describe('Projets', () => {
  it("affiche les projets de l'utilisateur avec leur rôle", async () => {
    globalThis.fetch = fakeServer({
      projects: [
        { id: '1', nom: 'API Paiement', role: 'ADMIN' },
        { id: '2', nom: 'Site Buzz', role: 'LECTEUR' },
      ],
    })

    renderProjets()

    expect(await page().findByRole('heading', { name: 'API Paiement' })).toBeInTheDocument()
    expect(page().getByRole('heading', { name: 'Site Buzz' })).toBeInTheDocument()
    expect(page().getByText('ADMIN')).toBeInTheDocument()
    expect(page().getByText('LECTEUR')).toBeInTheDocument()
    expect(page().getByRole('link', { name: 'API Paiement' })).toHaveAttribute('href', '/projets/1')
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/projects'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer fake-jwt' }),
      })
    )
  })

  it('liste aussi les projets dans la barre latérale', async () => {
    globalThis.fetch = fakeServer({ projects: [{ id: '1', nom: 'API Paiement', role: 'ADMIN' }] })
    renderProjets()

    await waitFor(() => expect(sidebarProjects()).toBeInTheDocument())
    expect(within(sidebarProjects()).getByRole('link', { name: /api paiement/i })).toHaveAttribute(
      'href',
      '/projets/1'
    )
  })

  it("affiche un état vide quand l'utilisateur n'a aucun projet", async () => {
    globalThis.fetch = fakeServer()
    renderProjets()
    expect(await page().findByText(/aucun projet/i)).toBeInTheDocument()
    expect(sidebarProjects()).not.toBeInTheDocument()
  })

  it('redirige vers la connexion si le jeton est invalide', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(401, { error: { message: 'Jeton manquant, invalide ou expiré.' } })
    )
    renderProjets()

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/connexion'))
    expect(localStorage.getItem('cryptex-token')).toBeNull()
  })

  it('crée un projet : il apparaît dans la page et dans la barre latérale', async () => {
    globalThis.fetch = fakeServer({
      onCreate: (body) => jsonResponse(201, { id: '9', nom: body.nom, role: 'ADMIN' }),
    })

    renderProjets()
    const user = userEvent.setup()
    await page().findByText(/aucun projet/i)

    await openModal(user)
    await user.type(screen.getByLabelText(/nom du projet/i), '  Nouveau  ')
    await user.click(screen.getByRole('button', { name: /^créer$/i }))

    await waitFor(() => expect(postCalls()).toHaveLength(1))
    expect(postCalls()[0][1].body).toBe(JSON.stringify({ nom: 'Nouveau' }))
    expect(await page().findByRole('heading', { name: 'Nouveau' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/nouveau/i)
    await waitFor(() =>
      expect(within(sidebarProjects()).getByRole('link', { name: /nouveau/i })).toBeInTheDocument()
    )
  })

  it("refuse un nom vide sans appeler l'API", async () => {
    globalThis.fetch = fakeServer()
    renderProjets()
    const user = userEvent.setup()
    await page().findByText(/aucun projet/i)

    await openModal(user)
    await user.type(screen.getByLabelText(/nom du projet/i), '   ')
    await user.click(screen.getByRole('button', { name: /^créer$/i }))

    expect(screen.getByText(/le nom du projet est obligatoire/i)).toBeInTheDocument()
    expect(postCalls()).toHaveLength(0)
  })

  it("affiche l'erreur renvoyée par l'API", async () => {
    globalThis.fetch = fakeServer({
      onCreate: () => jsonResponse(400, { error: { message: 'Les données du projet sont invalides.' } }),
    })

    renderProjets()
    const user = userEvent.setup()
    await page().findByText(/aucun projet/i)

    await openModal(user)
    await user.type(screen.getByLabelText(/nom du projet/i), 'Test')
    await user.click(screen.getByRole('button', { name: /^créer$/i }))

    expect(await screen.findByText(/données du projet sont invalides/i)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('ferme la fenêtre avec le bouton Annuler', async () => {
    globalThis.fetch = fakeServer()
    renderProjets()
    const user = userEvent.setup()
    await page().findByText(/aucun projet/i)

    await openModal(user)
    await user.click(screen.getByRole('button', { name: /annuler/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
