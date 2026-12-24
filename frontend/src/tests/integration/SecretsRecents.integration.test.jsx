import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import App from '../../App'

// CRY-33 – filtre « Modifiés récemment ». Seul le réseau est simulé : le faux serveur
// applique ?recents=true comme le backend (secrets modifiés ces 7 derniers jours).

const PROJECT_ID = '3b2efcef-53af-4275-91e5-9eaf90070013'
const RECENT = new Date(Date.now() - 2 * 86400000).toISOString()

const SECRETS = {
  DEV: [
    { id: 's1', nom: 'API_KEY', modifieLe: RECENT },
    { id: 's2', nom: 'DB_PASSWORD' },
    { id: 's3', nom: 'API_SECRET' },
  ],
  PROD: [{ id: 'p1', nom: 'STRIPE_KEY' }],
}

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function fakeServer() {
  return vi.fn(async (input) => {
    const url = new URL(input)
    if (url.pathname === '/projects') {
      return jsonResponse(200, [{ id: PROJECT_ID, nom: 'API Paiement', role: 'ADMIN' }])
    }
    if (url.pathname === `/projects/${PROJECT_ID}/secrets`) {
      const env = url.searchParams.get('env')
      const q = (url.searchParams.get('q') ?? '').toLowerCase()
      const recents = url.searchParams.get('recents') === 'true'
      const list = (SECRETS[env] ?? [])
        .filter((s) => s.nom.toLowerCase().includes(q))
        .filter((s) => !recents || s.modifieLe)
      return jsonResponse(200, { role: 'ADMIN', secrets: list })
    }
    return jsonResponse(404, { error: { message: 'Route introuvable.' } })
  })
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  )
}

const names = async (env = 'DEV') => {
  const list = await screen.findByRole('list', { name: new RegExp(`secrets.*${env}`, 'i') })
  return within(list).getAllByRole('listitem').map((li) => li.textContent)
}

const lastSecretsCall = () =>
  globalThis.fetch.mock.calls
    .map(([u]) => new URL(u))
    .filter((u) => u.pathname.endsWith('/secrets'))
    .at(-1)

beforeEach(async () => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', 'jwt')
  await i18n.changeLanguage('fr')
  globalThis.fetch = fakeServer()
})

describe('Secrets modifiés récemment (CRY-33)', () => {
  it('le bouton filtre la liste avec ?recents=true, puis revient à tous les secrets', async () => {
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    expect(await names()).toHaveLength(3)

    const filter = screen.getByRole('button', { name: /modifiés récemment/i })
    expect(filter).toHaveAttribute('aria-pressed', 'false')
    expect(lastSecretsCall().searchParams.has('recents')).toBe(false)

    await user.click(filter)
    expect(filter).toHaveAttribute('aria-pressed', 'true')
    expect(lastSecretsCall().searchParams.get('recents')).toBe('true')
    await vi.waitFor(async () => expect(await names()).toHaveLength(1))
    expect((await names())[0]).toMatch(/API_KEY/)

    await user.click(filter)
    expect(filter).toHaveAttribute('aria-pressed', 'false')
    await vi.waitFor(async () => expect(await names()).toHaveLength(3))
  })

  it('se combine avec la recherche', async () => {
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}?recents=true`)
    expect(await names()).toHaveLength(1)

    await user.type(screen.getByRole('searchbox'), 'API')
    await vi.waitFor(() => {
      const call = lastSecretsCall()
      expect(call.searchParams.get('q')).toBe('API')
      expect(call.searchParams.get('recents')).toBe('true')
    })
  })

  it("reste actif quand on change d'onglet, et affiche un message si rien n'a changé", async () => {
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}?recents=true`)
    expect(await names()).toHaveLength(1)

    await user.click(screen.getByRole('tab', { name: 'PROD' }))
    expect(await screen.findByText('Aucun secret modifié ces 7 derniers jours en PROD.')).toBeInTheDocument()
    expect(lastSecretsCall().searchParams.get('env')).toBe('PROD')
    expect(lastSecretsCall().searchParams.get('recents')).toBe('true')

    // « Afficher tous les secrets » enlève le filtre.
    await user.click(screen.getByRole('button', { name: /afficher tous les secrets/i }))
    expect(await names('PROD')).toEqual([expect.stringMatching(/STRIPE_KEY/)])
    expect(screen.getByRole('button', { name: /modifiés récemment/i })).toHaveAttribute('aria-pressed', 'false')
  })

  it("le filtre ouvert par l'adresse est actif dès le chargement", async () => {
    renderAt(`/projets/${PROJECT_ID}?recents=true`)
    expect(await names()).toHaveLength(1)
    expect(screen.getByRole('button', { name: /modifiés récemment/i })).toHaveAttribute('aria-pressed', 'true')
  })
})
