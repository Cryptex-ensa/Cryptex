import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import AjouterSecretModal from '../../components/AjouterSecretModal'
import { createSecret } from '../../services/secrets'
import { ApiError } from '../../services/api'

vi.mock('../../services/secrets', async () => {
  const actual = await vi.importActual('../../services/secrets')
  return { ...actual, createSecret: vi.fn() }
})

const PROJECT_ID = 'p-1'

function renderModal(props = {}) {
  const handlers = { onClose: vi.fn(), onCreated: vi.fn(), onUnauthorized: vi.fn() }
  render(
    <AjouterSecretModal projectId={PROJECT_ID} role="ADMIN" defaultEnv="DEV" {...handlers} {...props} />
  )
  return handlers
}

const nameInput = () => screen.getByLabelText(/nom du secret/i)
const valueInput = () => screen.getByLabelText('Valeur', { exact: true })
const submit = () => screen.getByRole('button', { name: /^ajouter$/i })
const envRadio = (env) => screen.getByRole('radio', { name: env })

beforeEach(async () => {
  vi.resetAllMocks()
  await i18n.changeLanguage('fr')
})

describe('AjouterSecretModal', () => {
  it("présélectionne l'environnement de l'onglet courant", () => {
    renderModal({ defaultEnv: 'TEST' })
    expect(screen.getByRole('dialog', { name: /ajouter un secret/i })).toBeInTheDocument()
    expect(envRadio('TEST')).toBeChecked()
    expect(nameInput()).toHaveFocus()
  })

  it('un ADMIN peut choisir les trois environnements', () => {
    renderModal()
    for (const env of ['DEV', 'TEST', 'PROD']) expect(envRadio(env)).toBeEnabled()
  })

  it('un DÉVELOPPEUR ne peut pas choisir PROD', () => {
    renderModal({ role: 'DEVELOPPEUR' })
    expect(envRadio('DEV')).toBeEnabled()
    expect(envRadio('TEST')).toBeEnabled()
    expect(envRadio('PROD')).toBeDisabled()
    expect(screen.getByText(/pas ajouter de secret en prod/i)).toBeInTheDocument()
  })

  it("un DÉVELOPPEUR sur l'onglet PROD démarre sur DEV", () => {
    renderModal({ role: 'DEVELOPPEUR', defaultEnv: 'PROD' })
    expect(envRadio('DEV')).toBeChecked()
  })

  it("exige un nom et une valeur sans appeler l'API", async () => {
    renderModal()
    await userEvent.click(submit())

    expect(screen.getByText(/le nom du secret est obligatoire/i)).toBeInTheDocument()
    expect(screen.getByText(/la valeur du secret est obligatoire/i)).toBeInTheDocument()
    expect(createSecret).not.toHaveBeenCalled()
  })

  it("envoie le nom nettoyé, la valeur telle quelle et l'environnement choisi", async () => {
    const created = { id: 's1', nom: 'DB_PASSWORD', env: 'PROD' }
    createSecret.mockResolvedValue(created)
    const { onCreated } = renderModal()
    const user = userEvent.setup()

    await user.click(envRadio('PROD'))
    await user.type(nameInput(), '  DB_PASSWORD ')
    await user.type(valueInput(), ' s3cr3t ')
    await user.click(submit())

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(created))
    expect(createSecret).toHaveBeenCalledWith(PROJECT_ID, {
      nom: 'DB_PASSWORD',
      valeur: ' s3cr3t ',
      env: 'PROD',
    })
  })

  it('la valeur est masquée par défaut', () => {
    renderModal()
    expect(valueInput()).toHaveAttribute('type', 'password')
  })

  it('affiche un message clair si le nom existe déjà (409)', async () => {
    createSecret.mockRejectedValue(new ApiError('Un secret portant ce nom existe déjà dans cet environnement.', 409))
    renderModal()
    const user = userEvent.setup()

    await user.type(nameInput(), 'API_KEY')
    await user.type(valueInput(), 'x')
    await user.click(submit())

    expect(await screen.findByText(/existe déjà en DEV/i)).toBeInTheDocument()
    expect(nameInput()).toHaveAttribute('aria-invalid', 'true')
    expect(submit()).toBeEnabled()
  })

  it('affiche un refus si le rôle ne le permet pas (403)', async () => {
    createSecret.mockRejectedValue(new ApiError('Accès refusé au projet.', 403))
    renderModal()
    const user = userEvent.setup()

    await user.type(nameInput(), 'API_KEY')
    await user.type(valueInput(), 'x')
    await user.click(submit())

    expect(await screen.findByText(/votre rôle ne permet pas/i)).toBeInTheDocument()
  })

  it('appelle onUnauthorized si le jeton a expiré (401)', async () => {
    createSecret.mockRejectedValue(new ApiError('Jeton manquant, invalide ou expiré.', 401))
    const { onUnauthorized, onCreated } = renderModal()
    const user = userEvent.setup()

    await user.type(nameInput(), 'API_KEY')
    await user.type(valueInput(), 'x')
    await user.click(submit())

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled())
    expect(onCreated).not.toHaveBeenCalled()
  })

  it("désactive les boutons pendant l'envoi", async () => {
    createSecret.mockReturnValue(new Promise(() => {}))
    renderModal()
    const user = userEvent.setup()

    await user.type(nameInput(), 'API_KEY')
    await user.type(valueInput(), 'x')
    await user.click(submit())

    expect(screen.getByRole('button', { name: /ajout\.\.\./i })).toBeDisabled()
    expect(screen.getByRole('button', { name: /annuler/i })).toBeDisabled()
  })

  it('se ferme avec Annuler ou Échap', async () => {
    const user = userEvent.setup()
    const { onClose } = renderModal()

    await user.click(screen.getByRole('button', { name: /annuler/i }))
    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
