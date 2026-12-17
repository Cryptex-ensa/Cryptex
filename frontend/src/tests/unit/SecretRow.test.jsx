import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../../i18n'
import SecretRow from '../../components/SecretRow'
import { REVEAL_DURATION_MS, revealSecret } from '../../services/secrets'
import { ApiError } from '../../services/api'

vi.mock('../../services/secrets', async () => {
  const actual = await vi.importActual('../../services/secrets')
  return { ...actual, revealSecret: vi.fn() }
})

const SECRET = { id: 's1', nom: 'DB_PASSWORD' }

function renderRow(props = {}) {
  const handlers = {
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onUnauthorized: vi.fn(),
    onNotFound: vi.fn(),
  }
  render(
    <ul>
      <SecretRow projectId="p1" secret={SECRET} env="DEV" role="ADMIN" {...handlers} {...props} />
    </ul>
  )
  return handlers
}

const revealButton = () => screen.queryByRole('button', { name: /révéler db_password/i })
const hideButton = () => screen.queryByRole('button', { name: /masquer db_password/i })
const editButton = () => screen.queryByRole('button', { name: /modifier db_password/i })
const deleteButton = () => screen.queryByRole('button', { name: /supprimer db_password/i })

beforeEach(async () => {
  vi.resetAllMocks()
  await i18n.changeLanguage('fr')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('SecretRow – boutons selon le rôle', () => {
  it('ADMIN : révéler, modifier et supprimer, même en PROD', () => {
    renderRow({ role: 'ADMIN', env: 'PROD' })
    expect(revealButton()).toBeInTheDocument()
    expect(editButton()).toBeInTheDocument()
    expect(deleteButton()).toBeInTheDocument()
  })

  it('DÉVELOPPEUR hors PROD : les trois actions', () => {
    renderRow({ role: 'DEVELOPPEUR', env: 'TEST' })
    expect(revealButton()).toBeInTheDocument()
    expect(editButton()).toBeInTheDocument()
    expect(deleteButton()).toBeInTheDocument()
  })

  it('DÉVELOPPEUR en PROD : seulement révéler', () => {
    renderRow({ role: 'DEVELOPPEUR', env: 'PROD' })
    expect(revealButton()).toBeInTheDocument()
    expect(editButton()).not.toBeInTheDocument()
    expect(deleteButton()).not.toBeInTheDocument()
  })

  it('LECTEUR : aucune action, valeur chiffrée', () => {
    renderRow({ role: 'LECTEUR' })
    expect(revealButton()).not.toBeInTheDocument()
    expect(editButton()).not.toBeInTheDocument()
    expect(deleteButton()).not.toBeInTheDocument()
    expect(screen.getByText(/valeur chiffrée/i)).toBeInTheDocument()
  })

  it('modifier et supprimer transmettent le secret', async () => {
    const { onEdit, onDelete } = renderRow()
    await userEvent.click(editButton())
    await userEvent.click(deleteButton())
    expect(onEdit).toHaveBeenCalledWith(SECRET)
    expect(onDelete).toHaveBeenCalledWith(SECRET)
  })
})

describe('SecretRow – révéler', () => {
  it("affiche la valeur renvoyée par l'API puis la masque", async () => {
    revealSecret.mockResolvedValue({ id: 's1', nom: 'DB_PASSWORD', env: 'DEV', valeur: 'p@ss-123' })
    renderRow()

    await userEvent.click(revealButton())

    expect(revealSecret).toHaveBeenCalledWith('p1', 's1')
    expect(await screen.findByLabelText(/valeur de db_password/i)).toHaveTextContent('p@ss-123')
    expect(hideButton()).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText(/valeur chiffrée/i)).not.toBeInTheDocument()

    await userEvent.click(hideButton())
    expect(screen.queryByText('p@ss-123')).not.toBeInTheDocument()
    expect(revealButton()).toHaveAttribute('aria-pressed', 'false')
  })

  it(`masque automatiquement la valeur après ${REVEAL_DURATION_MS / 1000} secondes`, async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    revealSecret.mockResolvedValue({ valeur: 'p@ss-123' })
    renderRow()

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(revealButton())
    expect(await screen.findByText('p@ss-123')).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(REVEAL_DURATION_MS - 1000))
    expect(screen.getByText('p@ss-123')).toBeInTheDocument()

    act(() => vi.advanceTimersByTime(1000))
    expect(screen.queryByText('p@ss-123')).not.toBeInTheDocument()
  })

  it('copie la valeur dans le presse-papiers', async () => {
    revealSecret.mockResolvedValue({ valeur: 'p@ss-123' })
    const user = userEvent.setup()
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
    renderRow()

    await user.click(revealButton())
    await user.click(await screen.findByRole('button', { name: /copier/i }))

    expect(writeText).toHaveBeenCalledWith('p@ss-123')
    expect(await screen.findByRole('button', { name: /copié/i })).toBeInTheDocument()
  })

  it('affiche un refus si le rôle ne le permet pas (403)', async () => {
    revealSecret.mockRejectedValue(new ApiError('Accès refusé au projet ou à ce secret.', 403))
    renderRow()

    await userEvent.click(revealButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(/ne permet pas de révéler/i)
  })

  it("affiche le message du backend en cas d'échec du déchiffrement (500)", async () => {
    revealSecret.mockRejectedValue(new ApiError('La valeur du secret n’a pas pu être vérifiée.', 500))
    renderRow()

    await userEvent.click(revealButton())

    expect(await screen.findByRole('alert')).toHaveTextContent(/n’a pas pu être vérifiée/i)
  })

  it('appelle onNotFound si le secret a été supprimé entre-temps (404)', async () => {
    revealSecret.mockRejectedValue(new ApiError('Projet ou secret introuvable.', 404))
    const { onNotFound } = renderRow()

    await userEvent.click(revealButton())

    await waitFor(() => expect(onNotFound).toHaveBeenCalled())
  })

  it('appelle onUnauthorized si le jeton a expiré (401)', async () => {
    revealSecret.mockRejectedValue(new ApiError('Jeton manquant, invalide ou expiré.', 401))
    const { onUnauthorized } = renderRow()

    await userEvent.click(revealButton())

    await waitFor(() => expect(onUnauthorized).toHaveBeenCalled())
  })

  it('affiche le badge « modifié récemment » si modifieLe est présent', () => {
    renderRow({ secret: { ...SECRET, modifieLe: new Date().toISOString() } })
    expect(screen.getByText(/modifié récemment/i)).toBeInTheDocument()
  })
})

describe('SecretRow – confidentialité', () => {
  it("la valeur n'est jamais dans le DOM tant qu'elle n'est pas révélée", () => {
    renderRow({ secret: { ...SECRET, valeur: 'ne-doit-pas-sortir' } })
    expect(document.body.innerHTML).not.toContain('ne-doit-pas-sortir')
    expect(revealSecret).not.toHaveBeenCalled()
  })

  it('masquer retire complètement la valeur du DOM', async () => {
    revealSecret.mockResolvedValue({ valeur: 'p@ss-123' })
    renderRow()

    await userEvent.click(revealButton())
    expect(await screen.findByText('p@ss-123')).toBeInTheDocument()

    await userEvent.click(hideButton())
    expect(document.body.innerHTML).not.toContain('p@ss-123')
  })

  it('le masquage automatique retire aussi la valeur du DOM', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    revealSecret.mockResolvedValue({ valeur: 'p@ss-123' })
    renderRow()

    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(revealButton())
    await screen.findByText('p@ss-123')
    act(() => vi.advanceTimersByTime(REVEAL_DURATION_MS))

    expect(document.body.innerHTML).not.toContain('p@ss-123')
  })

  it('chaque révélation redemande la valeur au serveur (rien gardé en mémoire)', async () => {
    revealSecret.mockResolvedValue({ valeur: 'p@ss-123' })
    const user = userEvent.setup()
    renderRow()

    await user.click(revealButton())
    await screen.findByText('p@ss-123')
    await user.click(hideButton())
    await user.click(revealButton())
    await screen.findByText('p@ss-123')

    expect(revealSecret).toHaveBeenCalledTimes(2)
  })
})
