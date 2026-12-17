import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import App from '../../App'

// Application complète (routes + page + fenêtre + services) ; seul le réseau est simulé.
// Le faux serveur ci-dessous reproduit les réponses de GET /projects et
// GET/POST /projects/:id/secrets telles que le backend les renvoie.

const PROJECT_ID = '3b2efcef-53af-4275-91e5-9eaf90070013'

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function fakeServer({ role = 'ADMIN', secretsByEnv = {}, onCreate } = {}) {
  return vi.fn(async (input, options = {}) => {
    const url = new URL(input)
    const method = options.method ?? 'GET'

    if (url.pathname === '/projects' && method === 'GET') {
      return jsonResponse(200, [{ id: PROJECT_ID, nom: 'API Paiement', role }])
    }
    if (url.pathname === `/projects/${PROJECT_ID}/secrets` && method === 'GET') {
      const env = url.searchParams.get('env')
      const q = (url.searchParams.get('q') ?? '').toLowerCase()
      const list = (secretsByEnv[env] ?? []).filter((s) => s.nom.toLowerCase().includes(q))
      return jsonResponse(200, { role, secrets: list })
    }
    if (url.pathname === `/projects/${PROJECT_ID}/secrets` && method === 'POST') {
      return onCreate(JSON.parse(options.body))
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

const secretsCalls = () =>
  globalThis.fetch.mock.calls
    .map(([u, o]) => ({ url: new URL(u), method: o?.method ?? 'GET' }))
    .filter(({ url, method }) => url.pathname.endsWith('/secrets') && method === 'GET')

beforeEach(async () => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', 'jwt')
  await i18n.changeLanguage('fr')
})

afterEach(() => {
  vi.useRealTimers()
})

describe('Page projet – secrets', () => {
  it('ouvre le projet depuis la liste et affiche ses secrets DEV', async () => {
    globalThis.fetch = fakeServer({
      secretsByEnv: { DEV: [{ id: 's1', nom: 'API_KEY' }, { id: 's2', nom: 'DB_PASSWORD' }] },
    })
    const user = userEvent.setup()
    renderAt('/projets')

    const main = within(screen.getByRole('main'))
    await user.click(await main.findByRole('link', { name: 'API Paiement' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'API Paiement' })).toBeInTheDocument()
    const list = await screen.findByRole('list', { name: /secrets dev/i })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('API_KEY'),
      expect.stringContaining('DB_PASSWORD'),
    ])
    expect(screen.getByRole('tab', { name: 'DEV' })).toHaveAttribute('aria-selected', 'true')
  })

  it("n'affiche jamais de valeur, seulement « Valeur chiffrée »", async () => {
    globalThis.fetch = fakeServer({ secretsByEnv: { DEV: [{ id: 's1', nom: 'API_KEY' }] } })
    renderAt(`/projets/${PROJECT_ID}`)

    const list = await screen.findByRole('list', { name: /secrets dev/i })
    expect(within(list).getByText(/valeur chiffrée/i)).toBeInTheDocument()
  })

  it('marque les secrets modifiés récemment (champ modifieLe)', async () => {
    globalThis.fetch = fakeServer({
      secretsByEnv: {
        DEV: [
          { id: 's1', nom: 'ANCIEN' },
          { id: 's2', nom: 'RECENT', modifieLe: new Date().toISOString() },
        ],
      },
    })
    renderAt(`/projets/${PROJECT_ID}`)

    const list = await screen.findByRole('list', { name: /secrets dev/i })
    const [ancien, recent] = within(list).getAllByRole('listitem')
    expect(within(ancien).queryByText(/modifié récemment/i)).not.toBeInTheDocument()
    expect(within(recent).getByText(/modifié récemment/i)).toBeInTheDocument()
  })

  it("change d'environnement avec les onglets (paramètre env de l'API)", async () => {
    globalThis.fetch = fakeServer({
      secretsByEnv: { DEV: [{ id: 's1', nom: 'DEV_ONLY' }], PROD: [{ id: 's2', nom: 'PROD_ONLY' }] },
    })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    await screen.findByText('DEV_ONLY')

    await user.click(screen.getByRole('tab', { name: 'PROD' }))

    expect(await screen.findByText('PROD_ONLY')).toBeInTheDocument()
    expect(screen.queryByText('DEV_ONLY')).not.toBeInTheDocument()
    expect(secretsCalls().at(-1).url.searchParams.get('env')).toBe('PROD')
  })

  it('recherche par nom via le paramètre q', async () => {
    globalThis.fetch = fakeServer({
      secretsByEnv: { DEV: [{ id: 's1', nom: 'API_KEY' }, { id: 's2', nom: 'DB_PASSWORD' }] },
    })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    await screen.findByText('API_KEY')

    await user.type(screen.getByRole('searchbox', { name: /rechercher un secret/i }), 'db')

    await waitFor(() => expect(screen.queryByText('API_KEY')).not.toBeInTheDocument())
    expect(screen.getByText('DB_PASSWORD')).toBeInTheDocument()
    expect(secretsCalls().at(-1).url.searchParams.get('q')).toBe('db')
  })

  it('affiche un message quand la recherche ne trouve rien', async () => {
    globalThis.fetch = fakeServer({ secretsByEnv: { DEV: [{ id: 's1', nom: 'API_KEY' }] } })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    await screen.findByText('API_KEY')

    await user.type(screen.getByRole('searchbox'), 'zzz')

    expect(await screen.findByText(/aucun secret ne correspond/i)).toBeInTheDocument()
  })

  it('ajoute un secret dans un autre environnement et bascule sur son onglet', async () => {
    const store = { DEV: [], PROD: [] }
    globalThis.fetch = fakeServer({
      secretsByEnv: store,
      onCreate: (body) => {
        const secret = { id: 'new', nom: body.nom }
        store[body.env].push(secret)
        return jsonResponse(201, { id: 'new', nom: body.nom, env: body.env })
      },
    })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    expect(await screen.findByText(/aucun secret en DEV/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /ajouter un secret/i }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: 'PROD' }))
    await user.type(within(dialog).getByLabelText(/nom du secret/i), 'STRIPE_KEY')
    await user.type(within(dialog).getByLabelText('Valeur', { exact: true }), 'sk_live_x')
    await user.click(within(dialog).getByRole('button', { name: /^ajouter$/i }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent(/STRIPE_KEY.*PROD/)
    expect(screen.getByRole('tab', { name: 'PROD' })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText('STRIPE_KEY')).toBeInTheDocument()
  })

  it('un LECTEUR ne voit pas le bouton « Ajouter un secret »', async () => {
    globalThis.fetch = fakeServer({ role: 'LECTEUR', secretsByEnv: { DEV: [] } })
    renderAt(`/projets/${PROJECT_ID}`)

    expect(await screen.findByText(/pas le droit d'ajouter/i)).toBeInTheDocument()
    expect(screen.getByText('LECTEUR')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ajouter un secret/i })).not.toBeInTheDocument()
  })

  it('un DÉVELOPPEUR peut ajouter, mais PROD est désactivé', async () => {
    globalThis.fetch = fakeServer({ role: 'DEVELOPPEUR', secretsByEnv: { DEV: [] } })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    await screen.findByText(/aucun secret en DEV/i)

    await user.click(screen.getByRole('button', { name: /ajouter un secret/i }))

    expect(screen.getByRole('radio', { name: 'PROD' })).toBeDisabled()
  })

  it("affiche « accès refusé » si l'utilisateur n'est pas membre (403)", async () => {
    globalThis.fetch = vi.fn(async (input) => {
      const url = new URL(input)
      if (url.pathname === '/projects') return jsonResponse(200, [])
      return jsonResponse(403, { error: { message: 'Accès refusé au projet.' } })
    })
    renderAt(`/projets/${PROJECT_ID}`)

    expect(await screen.findByText(/introuvable ou accès refusé/i)).toBeInTheDocument()
    expect(within(screen.getByRole('main')).getByRole('link', { name: /projets/i })).toHaveAttribute(
      'href',
      '/projets'
    )
  })

  it('renvoie vers la connexion si le jeton a expiré (401)', async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse(401, { error: { message: 'Jeton manquant, invalide ou expiré.' } })
    )
    renderAt(`/projets/${PROJECT_ID}`)

    expect(await screen.findByRole('heading', { name: /content de vous revoir/i })).toBeInTheDocument()
    expect(localStorage.getItem('cryptex-token')).toBeNull()
  })
})
