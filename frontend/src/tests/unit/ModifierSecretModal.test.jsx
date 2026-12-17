import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import ModifierSecretModal from '../../components/ModifierSecretModal'
import { updateSecret } from '../../services/secrets'
import { ApiError } from '../../services/api'

vi.mock('../../services/secrets', async () => {
  const actual = await vi.importActual('../../services/secrets')
  return { ...actual, updateSecret: vi.fn() }
})

const SECRET = { id: 's1', nom: 'DB_PASSWORD' }

function renderModal() {
  const handlers = { onClose: vi.fn(), onUpdated: vi.fn(), onUnauthorized: vi.fn(), onNotFound: vi.fn() }
  render(<ModifierSecretModal projectId="p1" secret={SECRET} env="TEST" {...handlers} />)
  return handlers
}

const valueInput = () => screen.getByLabelText('Nouvelle valeur', { exact: true })
const submit = () => screen.getByRole('button', { name: /^enregistrer$/i })

beforeEach(async () => {
  vi.resetAllMocks()
  await i18n.changeLanguage('fr')
})

describe('ModifierSecretModal', () => {
  it("rappelle le nom et l'environnement du secret, valeur masquée", () => {
    renderModal()
    expect(screen.getByRole('dialog', { name: /modifier un secret/i })).toBeInTheDocument()
    expect(screen.getByText('DB_PASSWORD')).toBeInTheDocument()
    expect(screen.getByText('TEST')).toBeInTheDocument()
    expect(valueInput()).toHaveAttribute('type', 'password')
  })

  it("exige une nouvelle valeur sans appeler l'API", async () => {
    renderModal()
    await userEvent.click(submit())
    expect(screen.getByRole('alert')).toHaveTextContent(/nouvelle valeur est obligatoire/i)
    expect(updateSecret).not.toHaveBeenCalled()
  })

  it('envoie la nouvelle valeur et transmet la réponse', async () => {
    const updated = { id: 's1', nom: 'DB_PASSWORD', env: 'TEST', modifieLe: '2026-12-17T10:00:00.000Z' }
    updateSecret.mockResolvedValue(updated)
    const { onUpdated } = renderModal()

    await userEvent.type(valueInput(), ' nouvelle ')
    await userEvent.click(submit())

    await waitFor(() => expect(onUpdated).toHaveBeenCalledWith(updated))
    expect(updateSecret).toHaveBeenCalledWith('p1', 's1', ' nouvelle ')
  })

  it("désactive les boutons pendant l'envoi", async () => {
    updateSecret.mockReturnValue(new Promise(() => {}))
    renderModal()

    await userEvent.type(valueInput(), 'x')
    await userEvent.click(submit())

    expect(screen.getByRole('button', { name: /enregistrement/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /annuler/i })).toBeDisabled()
  })

  it('affiche un refus (403) et permet de réessayer', async () => {
    updateSecret.mockRejectedValue(new ApiError('Accès refusé.', 403))
    renderModal()

    await userEvent.type(valueInput(), 'x')
    await userEvent.click(submit())

    expect(await screen.findByRole('alert')).toHaveTextContent(/ne permet pas de modifier/i)
    expect(submit()).toBeEnabled()
  })

  it('appelle onNotFound si le secret n’existe plus (404)', async () => {
    updateSecret.mockRejectedValue(new ApiError('Secret introuvable dans ce projet.', 404))
    const { onNotFound } = renderModal()

    await userEvent.type(valueInput(), 'x')
    await userEvent.click(submit())

    await waitFor(() => expect(onNotFound).toHaveBeenCalled())
  })

  it('appelle onUnauthorized si le jeton a expiré (401)', async () => {
    updateSecret.mockRejectedValue(new ApiError('Jeton manquant, invalide ou expiré.', 401))
    const { onUnauthorized } = renderModal()

    await userEvent.type(valueInput(), 'x')
    await userEvent.click(submit())

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled())
  })

  it('se ferme avec Annuler, Échap ou le fond sombre', async () => {
    const user = userEvent.setup()
    const { onClose } = renderModal()

    await user.click(screen.getByRole('button', { name: /annuler/i }))
    await user.keyboard('{Escape}')
    await user.click(screen.getByTestId('modal-overlay'))

    expect(onClose).toHaveBeenCalledTimes(3)
  })
})
