import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import SupprimerSecretModal from '../../components/SupprimerSecretModal'
import { deleteSecret } from '../../services/secrets'
import { ApiError } from '../../services/api'

vi.mock('../../services/secrets', async () => {
  const actual = await vi.importActual('../../services/secrets')
  return { ...actual, deleteSecret: vi.fn() }
})

const SECRET = { id: 's1', nom: 'DB_PASSWORD' }

function renderModal() {
  const handlers = { onClose: vi.fn(), onDeleted: vi.fn(), onUnauthorized: vi.fn() }
  render(<SupprimerSecretModal projectId="p1" secret={SECRET} env="PROD" {...handlers} />)
  return handlers
}

const confirmButton = () => screen.getByRole('button', { name: /^supprimer$/i })

beforeEach(async () => {
  vi.resetAllMocks()
  await i18n.changeLanguage('fr')
})

describe('SupprimerSecretModal', () => {
  it('demande une confirmation explicite avec le nom et l’environnement', () => {
    renderModal()
    const dialog = screen.getByRole('alertdialog', { name: /supprimer le secret/i })
    expect(dialog).toHaveTextContent(/« DB_PASSWORD » sera définitivement supprimé de PROD/)
    expect(screen.getByRole('button', { name: /annuler/i })).toHaveFocus()
    expect(deleteSecret).not.toHaveBeenCalled()
  })

  it('supprime après confirmation', async () => {
    deleteSecret.mockResolvedValue({})
    const { onDeleted } = renderModal()

    await userEvent.click(confirmButton())

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(SECRET))
    expect(deleteSecret).toHaveBeenCalledWith('p1', 's1')
  })

  it('considère un secret déjà supprimé (404) comme supprimé', async () => {
    deleteSecret.mockRejectedValue(new ApiError('Secret introuvable dans ce projet.', 404))
    const { onDeleted } = renderModal()

    await userEvent.click(confirmButton())

    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(SECRET))
  })

  it('affiche un refus (403) sans fermer la fenêtre', async () => {
    deleteSecret.mockRejectedValue(new ApiError('Accès refusé.', 403))
    const { onDeleted } = renderModal()

    await userEvent.click(confirmButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(/ne permet pas de supprimer/i)
    expect(onDeleted).not.toHaveBeenCalled()
    expect(confirmButton()).toBeEnabled()
  })

  it('appelle onUnauthorized si le jeton a expiré (401)', async () => {
    deleteSecret.mockRejectedValue(new ApiError('Jeton manquant, invalide ou expiré.', 401))
    const { onUnauthorized } = renderModal()

    await userEvent.click(confirmButton())

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled())
  })

  it("désactive les boutons pendant l'envoi", async () => {
    deleteSecret.mockReturnValue(new Promise(() => {}))
    renderModal()

    await userEvent.click(confirmButton())

    expect(screen.getByRole('button', { name: /suppression/i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /annuler/i })).toBeDisabled()
  })

  it('Annuler ferme sans supprimer', async () => {
    const { onClose } = renderModal()
    await userEvent.click(screen.getByRole('button', { name: /annuler/i }))
    expect(onClose).toHaveBeenCalled()
    expect(deleteSecret).not.toHaveBeenCalled()
  })
})
