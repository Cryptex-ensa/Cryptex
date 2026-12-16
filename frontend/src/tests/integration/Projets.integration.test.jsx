import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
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

function renderProjets() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter initialEntries={['/projets']}>
        <Projets />
      </MemoryRouter>
    </I18nextProvider>
  )
}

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
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(200, [
        { id: '1', nom: 'API Paiement', role: 'ADMIN' },
        { id: '2', nom: 'Site Buzz', role: 'LECTEUR' },
      ])
    )

    renderProjets()

    expect(await screen.findByText('API Paiement')).toBeInTheDocument()
    expect(screen.getByText('Site Buzz')).toBeInTheDocument()
    expect(screen.getByText('ADMIN')).toBeInTheDocument()
    expect(screen.getByText('LECTEUR')).toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/projects'),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer fake-jwt' }),
      })
    )
  })

  it("affiche un état vide quand l'utilisateur n'a aucun projet", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, []))
    renderProjets()
    expect(await screen.findByText(/aucun projet/i)).toBeInTheDocument()
  })

  it('redirige vers la connexion si le jeton est invalide', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(401, { error: { message: 'Jeton manquant, invalide ou expiré.' } })
    )
    renderProjets()

    await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/connexion'))
    expect(localStorage.getItem('cryptex-token')).toBeNull()
  })

  it('crée un projet et l’ajoute à la liste', async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, []))
      .mockResolvedValueOnce(jsonResponse(201, { id: '9', nom: 'Nouveau', role: 'ADMIN' }))

    renderProjets()
    const user = userEvent.setup()
    await screen.findByText(/aucun projet/i)

    await openModal(user)
    await user.type(screen.getByLabelText(/nom du projet/i), '  Nouveau  ')
    await user.click(screen.getByRole('button', { name: /^créer$/i }))

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenLastCalledWith(
        expect.stringContaining('/projects'),
        expect.objectContaining({ method: 'POST', body: JSON.stringify({ nom: 'Nouveau' }) })
      )
    })
    expect(await screen.findByRole('heading', { name: 'Nouveau' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(/nouveau/i)
  })

  it("refuse un nom vide sans appeler l'API", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, []))
    renderProjets()
    const user = userEvent.setup()
    await screen.findByText(/aucun projet/i)

    await openModal(user)
    await user.type(screen.getByLabelText(/nom du projet/i), '   ')
    await user.click(screen.getByRole('button', { name: /^créer$/i }))

    expect(screen.getByText(/le nom du projet est obligatoire/i)).toBeInTheDocument()
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })

  it("affiche l'erreur renvoyée par l'API", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, []))
      .mockResolvedValueOnce(
        jsonResponse(400, { error: { message: 'Les données du projet sont invalides.' } })
      )

    renderProjets()
    const user = userEvent.setup()
    await screen.findByText(/aucun projet/i)

    await openModal(user)
    await user.type(screen.getByLabelText(/nom du projet/i), 'Test')
    await user.click(screen.getByRole('button', { name: /^créer$/i }))

    expect(await screen.findByText(/données du projet sont invalides/i)).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('ferme la fenêtre avec le bouton Annuler', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, []))
    renderProjets()
    const user = userEvent.setup()
    await screen.findByText(/aucun projet/i)

    await openModal(user)
    await user.click(screen.getByRole('button', { name: /annuler/i }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
