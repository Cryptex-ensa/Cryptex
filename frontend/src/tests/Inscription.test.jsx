import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { I18nextProvider } from 'react-i18next'
import i18n from '../i18n'
import Inscription from '../pages/Inscription'

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

function renderInscription() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <Inscription />
      </MemoryRouter>
    </I18nextProvider>
  )
}

const getPasswordInput = () => screen.getByLabelText('Mot de passe', { exact: true })
const getConfirmInput = () => screen.getByLabelText('Confirmer le mot de passe', { exact: true })

beforeEach(() => {
  vi.resetAllMocks()
})

describe('Inscription', () => {
  it('affiche tous les champs du formulaire', () => {
    renderInscription()
    expect(screen.getByLabelText(/^nom$/i)).toBeInTheDocument()
    expect(screen.getByLabelText(/adresse e-mail/i)).toBeInTheDocument()
    expect(getPasswordInput()).toBeInTheDocument()
    expect(getConfirmInput()).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /créer mon compte/i })).toBeInTheDocument()
  })

  it('refuse un mot de passe de moins de 12 caractères sans appeler l’API', async () => {
    renderInscription()
    const user = userEvent.setup()
    global.fetch = vi.fn()

    await user.type(screen.getByLabelText(/^nom$/i), 'Hiba')
    await user.type(screen.getByLabelText(/adresse e-mail/i), 'hiba@cryptex.com')
    await user.type(getPasswordInput(), 'court1234')
    await user.type(getConfirmInput(), 'court1234')
    await user.click(screen.getByRole('button', { name: /créer mon compte/i }))

    expect(await screen.findByText(/au moins 12 caractères/i)).toBeInTheDocument()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('refuse si les deux mots de passe ne correspondent pas', async () => {
    renderInscription()
    const user = userEvent.setup()
    global.fetch = vi.fn()

    await user.type(screen.getByLabelText(/^nom$/i), 'Hiba')
    await user.type(screen.getByLabelText(/adresse e-mail/i), 'hiba@cryptex.com')
    await user.type(getPasswordInput(), 'motdepasse123')
    await user.type(getConfirmInput(), 'motdepasseautre')
    await user.click(screen.getByRole('button', { name: /créer mon compte/i }))

    expect(await screen.findByText(/ne correspondent pas/i)).toBeInTheDocument()
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('inscrit l’utilisateur et redirige vers /connexion en cas de succès', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: 1, nom: 'Hiba', email: 'hiba@cryptex.com' }),
    })

    renderInscription()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/^nom$/i), 'Hiba')
    await user.type(screen.getByLabelText(/adresse e-mail/i), 'hiba@cryptex.com')
    await user.type(getPasswordInput(), 'motdepasse123')
    await user.type(getConfirmInput(), 'motdepasse123')
    await user.click(screen.getByRole('button', { name: /créer mon compte/i }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/auth/register'),
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            nom: 'Hiba',
            email: 'hiba@cryptex.com',
            motDePasse: 'motdepasse123',
          }),
        })
      )
    })

    await waitFor(() => {
      expect(mockNavigate).toHaveBeenCalledWith('/connexion')
    })
  })

  it('affiche une erreur si l’e-mail est déjà utilisé (409)', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({
        error: { code: 'REQUEST_ERROR', message: 'Cet e-mail est déjà utilisé.' },
      }),
    })

    renderInscription()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/^nom$/i), 'Hiba')
    await user.type(screen.getByLabelText(/adresse e-mail/i), 'existe@cryptex.com')
    await user.type(getPasswordInput(), 'motdepasse123')
    await user.type(getConfirmInput(), 'motdepasse123')
    await user.click(screen.getByRole('button', { name: /créer mon compte/i }))

    expect(await screen.findByText(/cet e-mail est déjà utilisé/i)).toBeInTheDocument()
    expect(mockNavigate).not.toHaveBeenCalled()
  })

  it('désactive le bouton et affiche "Création..." pendant la soumission', async () => {
    let resolveFetch
    global.fetch = vi.fn(() => new Promise((resolve) => { resolveFetch = resolve }))

    renderInscription()
    const user = userEvent.setup()

    await user.type(screen.getByLabelText(/^nom$/i), 'Hiba')
    await user.type(screen.getByLabelText(/adresse e-mail/i), 'hiba@cryptex.com')
    await user.type(getPasswordInput(), 'motdepasse123')
    await user.type(getConfirmInput(), 'motdepasse123')
    await user.click(screen.getByRole('button', { name: /créer mon compte/i }))

    expect(screen.getByRole('button', { name: /création\.\.\./i })).toBeDisabled()

    resolveFetch({ ok: true, json: async () => ({ id: 1 }) })
  })

  it('propose un lien vers la connexion', () => {
    renderInscription()
    expect(screen.getByRole('link', { name: /se connecter/i })).toBeInTheDocument()
  })
})