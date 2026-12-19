import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import AjouterMembreModal from '../../components/AjouterMembreModal'
import { addMember } from '../../services/members'
import { ApiError } from '../../services/api'

vi.mock('../../services/members', async () => {
  const actual = await vi.importActual('../../services/members')
  return { ...actual, addMember: vi.fn() }
})

const PROJECT_ID = 'p-1'

function renderModal() {
  const handlers = { onClose: vi.fn(), onAdded: vi.fn(), onUnauthorized: vi.fn() }
  render(<AjouterMembreModal projectId={PROJECT_ID} {...handlers} />)
  return handlers
}

const emailInput = () => screen.getByLabelText(/e-mail/i)
const roleSelect = () => screen.getByLabelText(/rôle/i)
const submit = () => screen.getByRole('button', { name: /^ajouter$/i })

beforeEach(async () => {
  vi.resetAllMocks()
  await i18n.changeLanguage('fr')
})

describe('AjouterMembreModal', () => {
  it("s'ouvre avec le champ e-mail sélectionné et DÉVELOPPEUR par défaut", () => {
    renderModal()
    expect(screen.getByRole('dialog', { name: /inviter un membre/i })).toBeInTheDocument()
    expect(emailInput()).toHaveFocus()
    expect(roleSelect()).toHaveValue('DEVELOPPEUR')
    expect(screen.getAllByRole('option').map((o) => o.value)).toEqual(['ADMIN', 'DEVELOPPEUR', 'LECTEUR'])
  })

  it("exige un e-mail valide sans appeler l'API", async () => {
    const user = userEvent.setup()
    renderModal()

    await user.click(submit())
    expect(screen.getByRole('alert')).toHaveTextContent(/obligatoire/i)

    await user.type(emailInput(), 'pas-un-email')
    await user.click(submit())
    expect(screen.getByRole('alert')).toHaveTextContent(/pas valide/i)
    expect(addMember).not.toHaveBeenCalled()
  })

  it("envoie l'e-mail nettoyé et le rôle choisi, puis prévient la page", async () => {
    const member = { id: 'u2', nom: 'Salma', email: 'salma@test.loc', role: 'LECTEUR' }
    addMember.mockResolvedValue(member)
    const user = userEvent.setup()
    const { onAdded } = renderModal()

    await user.type(emailInput(), '  Salma@Test.loc ')
    await user.selectOptions(roleSelect(), 'LECTEUR')
    await user.click(submit())

    await waitFor(() => expect(onAdded).toHaveBeenCalledWith(member))
    expect(addMember).toHaveBeenCalledWith(PROJECT_ID, { email: 'salma@test.loc', role: 'LECTEUR' })
  })

  it.each([
    [404, /aucun compte avec cet e-mail/i],
    [409, /déjà membre/i],
    [403, /seul un admin/i],
  ])('affiche un message clair pour une erreur %i', async (status, message) => {
    addMember.mockRejectedValue(new ApiError('', status))
    const user = userEvent.setup()
    const { onAdded } = renderModal()

    await user.type(emailInput(), 'x@test.loc')
    await user.click(submit())

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(onAdded).not.toHaveBeenCalled()
    expect(submit()).toBeEnabled()
  })

  it('renvoie vers la connexion si le jeton a expiré (401)', async () => {
    addMember.mockRejectedValue(new ApiError('', 401))
    const user = userEvent.setup()
    const { onUnauthorized } = renderModal()

    await user.type(emailInput(), 'x@test.loc')
    await user.click(submit())

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled())
  })

  it('se ferme avec Annuler', async () => {
    const user = userEvent.setup()
    const { onClose } = renderModal()
    await user.click(screen.getByRole('button', { name: /annuler/i }))
    expect(onClose).toHaveBeenCalled()
  })
})
