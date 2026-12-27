import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import RetirerMembreModal from '../../components/RetirerMembreModal'
import QuitterProjetModal from '../../components/QuitterProjetModal'
import { removeMember, leaveProject } from '../../services/members'
import { ApiError } from '../../services/api'

vi.mock('../../services/members', async () => {
  const actual = await vi.importActual('../../services/members')
  return { ...actual, removeMember: vi.fn(), leaveProject: vi.fn() }
})

const MEMBER = { id: 'u2', nom: 'Salma', email: 'salma@test.loc', role: 'DEVELOPPEUR' }

beforeEach(async () => {
  vi.resetAllMocks()
  await i18n.changeLanguage('fr')
})

function renderRetirer() {
  const h = { onClose: vi.fn(), onRemoved: vi.fn(), onUnauthorized: vi.fn() }
  render(<RetirerMembreModal projectId="p1" member={MEMBER} {...h} />)
  return h
}

function renderQuitter(props = {}) {
  const h = { onClose: vi.fn(), onLeft: vi.fn(), onUnauthorized: vi.fn() }
  render(<QuitterProjetModal projectId="p1" projectName="API Paiement" lastAdmin={false} {...h} {...props} />)
  return h
}

describe('RetirerMembreModal (CRY-30)', () => {
  it('explique la conséquence, avec Annuler sélectionné par défaut', () => {
    renderRetirer()
    expect(screen.getByRole('alertdialog', { name: 'Retirer Salma du projet ?' })).toHaveTextContent('salma@test.loc')
    expect(screen.getByText(/une alerte invitera les admins/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Annuler' })).toHaveFocus()
  })

  it('retire le membre puis prévient la page', async () => {
    removeMember.mockResolvedValue({})
    const { onRemoved } = renderRetirer()
    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    await waitFor(() => expect(onRemoved).toHaveBeenCalledWith(MEMBER))
    expect(removeMember).toHaveBeenCalledWith('p1', 'u2')
  })

  it('considère un membre déjà retiré (404) comme un succès', async () => {
    removeMember.mockRejectedValue(new ApiError('', 404))
    const { onRemoved } = renderRetirer()
    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    await waitFor(() => expect(onRemoved).toHaveBeenCalled())
  })

  it.each([
    [409, /au moins un Admin/i],
    [403, /seul un admin/i],
    [500, /erreur lors du retrait/i],
  ])('affiche un message pour une erreur %i', async (status, message) => {
    removeMember.mockRejectedValue(new ApiError('', status))
    const { onRemoved } = renderRetirer()
    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(onRemoved).not.toHaveBeenCalled()
  })

  it('renvoie vers la connexion sur 401', async () => {
    removeMember.mockRejectedValue(new ApiError('', 401))
    const { onUnauthorized } = renderRetirer()
    await userEvent.click(screen.getByRole('button', { name: 'Retirer' }))
    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled())
  })
})

describe('QuitterProjetModal (CRY-31)', () => {
  it('quitte le projet après confirmation', async () => {
    leaveProject.mockResolvedValue({})
    const { onLeft } = renderQuitter()
    expect(screen.getByRole('alertdialog', { name: 'Quitter API Paiement ?' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Quitter' }))
    await waitFor(() => expect(onLeft).toHaveBeenCalled())
    expect(leaveProject).toHaveBeenCalledWith('p1')
  })

  it('bloque le dernier Admin avec une explication, sans appeler l’API', async () => {
    renderQuitter({ lastAdmin: true })
    expect(screen.getByRole('alert')).toHaveTextContent(/dernier Admin/i)
    expect(screen.getByRole('button', { name: 'Quitter' })).toBeDisabled()
    expect(leaveProject).not.toHaveBeenCalled()
  })

  it('bloque aussi si le serveur répond 409', async () => {
    leaveProject.mockRejectedValue(new ApiError('', 409))
    const { onLeft } = renderQuitter()
    await userEvent.click(screen.getByRole('button', { name: 'Quitter' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/dernier Admin/i)
    expect(screen.getByRole('button', { name: 'Quitter' })).toBeDisabled()
    expect(onLeft).not.toHaveBeenCalled()
  })

  it('considère « déjà plus membre » (403) comme un départ réussi', async () => {
    leaveProject.mockRejectedValue(new ApiError('', 403))
    const { onLeft } = renderQuitter()
    await userEvent.click(screen.getByRole('button', { name: 'Quitter' }))
    await waitFor(() => expect(onLeft).toHaveBeenCalled())
  })
})
