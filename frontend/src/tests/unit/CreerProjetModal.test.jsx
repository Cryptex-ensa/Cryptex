import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import CreerProjetModal from '../../components/CreerProjetModal'
import { createProject, ApiError } from '../../services/projects'

vi.mock('../../services/projects', async () => {
  const actual = await vi.importActual('../../services/projects')
  return { ...actual, createProject: vi.fn() }
})

function renderModal() {
  const props = { onClose: vi.fn(), onCreated: vi.fn(), onUnauthorized: vi.fn() }
  render(<CreerProjetModal {...props} />)
  return props
}

const nameInput = () => screen.getByLabelText(/nom du projet/i)
const submitButton = () => screen.getByRole('button', { name: /^créer$/i })

beforeEach(async () => {
  vi.resetAllMocks()
  await i18n.changeLanguage('fr')
})

describe('CreerProjetModal', () => {
  it('affiche une fenêtre accessible avec le champ nom', () => {
    renderModal()
    expect(screen.getByRole('dialog', { name: /créer un projet/i })).toBeInTheDocument()
    expect(nameInput()).toHaveFocus()
    expect(nameInput()).toHaveAttribute('maxLength', '160')
  })

  it("refuse un nom vide sans appeler l'API", async () => {
    renderModal()
    await userEvent.click(submitButton())

    expect(screen.getByText(/le nom du projet est obligatoire/i)).toBeInTheDocument()
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true')
    expect(createProject).not.toHaveBeenCalled()
  })

  it("refuse un nom composé uniquement d'espaces", async () => {
    renderModal()
    await userEvent.type(nameInput(), '    ')
    await userEvent.click(submitButton())

    expect(screen.getByText(/le nom du projet est obligatoire/i)).toBeInTheDocument()
    expect(createProject).not.toHaveBeenCalled()
  })

  it('envoie le nom sans espaces autour et transmet le projet créé', async () => {
    const project = { id: '1', nom: 'API Paiement', role: 'ADMIN' }
    createProject.mockResolvedValue(project)
    const { onCreated } = renderModal()

    await userEvent.type(nameInput(), '  API Paiement  ')
    await userEvent.click(submitButton())

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(project))
    expect(createProject).toHaveBeenCalledWith('API Paiement')
  })

  it("désactive les boutons pendant l'envoi", async () => {
    createProject.mockReturnValue(new Promise(() => {}))
    renderModal()

    await userEvent.type(nameInput(), 'Projet')
    await userEvent.click(submitButton())

    expect(screen.getByRole('button', { name: /création\.\.\./i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /annuler/i })).toBeDisabled()
  })

  it("affiche le message d'erreur de l'API et permet de réessayer", async () => {
    createProject.mockRejectedValue(new ApiError('Les données du projet sont invalides.', 400))
    const { onCreated } = renderModal()

    await userEvent.type(nameInput(), 'Projet')
    await userEvent.click(submitButton())

    expect(await screen.findByText('Les données du projet sont invalides.')).toBeInTheDocument()
    expect(submitButton()).toBeEnabled()
    expect(onCreated).not.toHaveBeenCalled()
  })

  it("affiche un message générique si l'API ne donne pas de message", async () => {
    createProject.mockRejectedValue(new ApiError('', 500))
    renderModal()

    await userEvent.type(nameInput(), 'Projet')
    await userEvent.click(submitButton())

    expect(await screen.findByText(/une erreur est survenue/i)).toBeInTheDocument()
  })

  it('appelle onUnauthorized si le jeton est expiré (401)', async () => {
    createProject.mockRejectedValue(new ApiError('Jeton manquant, invalide ou expiré.', 401))
    const { onUnauthorized, onCreated } = renderModal()

    await userEvent.type(nameInput(), 'Projet')
    await userEvent.click(submitButton())

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled())
    expect(onCreated).not.toHaveBeenCalled()
  })

  it('se ferme avec Annuler, Échap ou le fond sombre', async () => {
    const user = userEvent.setup()
    const { onClose } = renderModal()

    await user.click(screen.getByRole('button', { name: /annuler/i }))
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('dialog').previousSibling)

    expect(onClose).toHaveBeenCalledTimes(3)
  })
})
