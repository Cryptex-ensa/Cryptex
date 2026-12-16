import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { I18nextProvider } from 'react-i18next'
import i18n from '../i18n'
import Connexion from '../pages/Connexion'

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

function renderConnexion() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <Connexion />
      </MemoryRouter>
    </I18nextProvider>
  )
}

// le label exact "Mot de passe" matche aussi le bouton œil ("Afficher le mot de passe")
// en recherche substring/regex, donc on force une correspondance exacte du texte du label
const getPasswordInput = () => screen.getByLabelText('Mot de passe', { exact: true })

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
})

describe('Connexion', () => {
  it('affiche le formulaire de connexion', () => {
    renderConnexion()
    expect(screen.getByLabelText(/adresse e-mail/i)).toBeInTheDocument()
    expect(getPasswordInput()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /déverrouiller/i })).toBeInTheDocument()
  })

  it("connecte l'utilisateur, stocke le token et redirige vers l'accueil", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ jeton: 'fake-jwt-token' }),
    })

    renderConnexion()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/adresse e-mail/i), 'test@cryptex.com')
    await user.type(getPasswordInput(), 'motdepasse123')
    await user.click(screen.getByRole('button', { name: /déverrouiller/i }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/auth/login'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ email: 'test@cryptex.com', motDePasse: 'motdepasse123' }),
        })
      )
    })

    await waitFor(() => {
      expect(localStorage.getItem('cryptex-token')).toBe('fake-jwt-token')
      expect(mockNavigate).toHaveBeenCalledWith('/projets')
    })
  })

  it("affiche un message d'erreur si les identifiants sont invalides", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({
        error: { code: 'REQUEST_ERROR', message: 'E-mail ou mot de passe incorrect.' },
      }),
    })

    renderConnexion()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/adresse e-mail/i), 'test@cryptex.com')
    await user.type(getPasswordInput(), 'mauvaismdp')
    await user.click(screen.getByRole('button', { name: /déverrouiller/i }))

    expect(await screen.findByText(/e-mail ou mot de passe incorrect/i)).toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('désactive le bouton et affiche "Connexion..." pendant la soumission', async () => {
    let resolveFetch
    global.fetch = vi.fn(() => new Promise((resolve) => { resolveFetch = resolve }))

    renderConnexion()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/adresse e-mail/i), 'test@cryptex.com')
    await user.type(getPasswordInput(), 'motdepasse123')
    await user.click(screen.getByRole('button', { name: /déverrouiller/i }))

    expect(screen.getByRole('button', { name: /connexion\.\.\./i })).toBeDisabled()

    resolveFetch({ ok: true, json: async () => ({ jeton: 'x' }) })
  })

  it("propose un lien vers l'inscription", () => {
    renderConnexion()
    expect(screen.getByRole('link', { name: /s'inscrire/i })).toBeInTheDocument()
  })
})