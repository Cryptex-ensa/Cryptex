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
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'PROD' })).toHaveAttribute('aria-selected', 'true')
    )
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

// Faux serveur « avec état » : reproduit les réponses de reveal / PUT / DELETE du backend.
function statefulServer({ role = 'ADMIN', secrets }) {
  const store = secrets.map((s) => ({ ...s }))
  const base = `/projects/${PROJECT_ID}/secrets`
  return vi.fn(async (input, options = {}) => {
    const url = new URL(input)
    const method = options.method ?? 'GET'
    const match = url.pathname.match(new RegExp(`^${base}/([^/]+)(/reveal)?$`))

    if (url.pathname === '/projects') return jsonResponse(200, [{ id: PROJECT_ID, nom: 'API Paiement', role }])
    if (url.pathname === base && method === 'GET') {
      const env = url.searchParams.get('env')
      const list = store
        .filter((s) => s.env === env)
        .map(({ id, nom, modifieLe }) => ({ id, nom, ...(modifieLe ? { modifieLe } : {}) }))
      return jsonResponse(200, { role, secrets: list })
    }
    if (!match) return jsonResponse(404, { error: { message: 'Route introuvable.' } })

    const secret = store.find((s) => s.id === match[1])
    if (!secret) return jsonResponse(404, { error: { message: 'Secret introuvable dans ce projet.' } })
    if (match[2] && method === 'GET') {
      return jsonResponse(200, { id: secret.id, nom: secret.nom, env: secret.env, valeur: secret.valeur })
    }
    if (method === 'PUT') {
      secret.valeur = JSON.parse(options.body).valeur
      secret.modifieLe = new Date().toISOString()
      return jsonResponse(200, { id: secret.id, nom: secret.nom, env: secret.env, modifieLe: secret.modifieLe })
    }
    if (method === 'DELETE') {
      store.splice(store.indexOf(secret), 1)
      return { ok: true, status: 204, json: async () => { throw new SyntaxError('empty') } }
    }
    return jsonResponse(404, { error: { message: 'Route introuvable.' } })
  })
}

describe('Page projet – révéler, modifier, supprimer', () => {
  const secrets = [
    { id: 'a', nom: 'API_KEY', env: 'DEV', valeur: 'ancienne-valeur' },
    { id: 'b', nom: 'DB_PASSWORD', env: 'DEV', valeur: 'db-pass' },
  ]

  it('révèle, modifie puis supprime un secret, la liste suit le serveur', async () => {
    globalThis.fetch = statefulServer({ secrets })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    const list = await screen.findByRole('list', { name: /secrets dev/i })

    // Révéler
    await user.click(within(list).getByRole('button', { name: /révéler api_key/i }))
    expect(await within(list).findByLabelText(/valeur de api_key/i)).toHaveTextContent('ancienne-valeur')

    // Modifier
    await user.click(within(list).getByRole('button', { name: /modifier api_key/i }))
    const dialog = screen.getByRole('dialog', { name: /modifier un secret/i })
    await user.type(within(dialog).getByLabelText('Nouvelle valeur', { exact: true }), 'nouvelle-valeur')
    await user.click(within(dialog).getByRole('button', { name: /^enregistrer$/i }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent(/API_KEY.*modifié en DEV/)
    const rowApi = () => within(screen.getByRole('list', { name: /secrets dev/i })).getAllByRole('listitem')[0]
    await waitFor(() => expect(within(rowApi()).getByText(/modifié récemment/i)).toBeInTheDocument())

    await user.click(within(rowApi()).getByRole('button', { name: /révéler api_key/i }))
    expect(await within(rowApi()).findByLabelText(/valeur de api_key/i)).toHaveTextContent('nouvelle-valeur')

    // Supprimer
    await user.click(within(rowApi()).getByRole('button', { name: /supprimer api_key/i }))
    const confirm = screen.getByRole('alertdialog')
    await user.click(within(confirm).getByRole('button', { name: /^supprimer$/i }))

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument())
    expect(screen.getByRole('status')).toHaveTextContent(/API_KEY.*supprimé de DEV/)
    await waitFor(() => expect(screen.queryByText('API_KEY')).not.toBeInTheDocument())
    expect(screen.getByText('DB_PASSWORD')).toBeInTheDocument()

    const methods = globalThis.fetch.mock.calls.map(([, o]) => o?.method).filter(Boolean)
    expect(methods).toEqual(['PUT', 'DELETE'])
  })

  it('annuler la suppression ne supprime rien', async () => {
    globalThis.fetch = statefulServer({ secrets })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    const list = await screen.findByRole('list', { name: /secrets dev/i })

    await user.click(within(list).getByRole('button', { name: /supprimer api_key/i }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: /annuler/i }))

    expect(screen.getByText('API_KEY')).toBeInTheDocument()
    expect(globalThis.fetch.mock.calls.some(([, o]) => o?.method === 'DELETE')).toBe(false)
  })

  it('un secret supprimé par quelqu’un d’autre disparaît quand on veut le révéler', async () => {
    const server = statefulServer({ secrets })
    globalThis.fetch = server
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    const list = await screen.findByRole('list', { name: /secrets dev/i })

    // suppression « par un autre utilisateur » directement sur le serveur
    await server(`http://localhost:3000/projects/${PROJECT_ID}/secrets/a`, { method: 'DELETE' })
    await user.click(within(list).getByRole('button', { name: /révéler api_key/i }))

    await waitFor(() => expect(screen.queryByText('API_KEY')).not.toBeInTheDocument())
  })

  it('DÉVELOPPEUR en PROD : peut révéler, mais ni modifier ni supprimer', async () => {
    globalThis.fetch = statefulServer({
      role: 'DEVELOPPEUR',
      secrets: [{ id: 'p', nom: 'STRIPE_KEY', env: 'PROD', valeur: 'sk_live' }],
    })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}?env=PROD`)
    const list = await screen.findByRole('list', { name: /secrets prod/i })

    expect(within(list).queryByRole('button', { name: /modifier/i })).not.toBeInTheDocument()
    expect(within(list).queryByRole('button', { name: /supprimer/i })).not.toBeInTheDocument()
    await user.click(within(list).getByRole('button', { name: /révéler stripe_key/i }))
    expect(await within(list).findByText('sk_live')).toBeInTheDocument()
  })

  it('LECTEUR : aucune action sur les secrets', async () => {
    globalThis.fetch = statefulServer({ role: 'LECTEUR', secrets })
    renderAt(`/projets/${PROJECT_ID}`)
    const list = await screen.findByRole('list', { name: /secrets dev/i })

    expect(within(list).queryAllByRole('button')).toHaveLength(0)
    expect(within(list).getAllByText(/valeur chiffrée/i)).toHaveLength(2)
  })
})

describe('RG-18 – un nom unique par environnement', () => {
  // Faux serveur qui applique la même contrainte que la base :
  // @@unique([projetId, environnement, nom])
  function serverWithUniqueness() {
    const store = []
    return vi.fn(async (input, options = {}) => {
      const url = new URL(input)
      const method = options.method ?? 'GET'
      if (url.pathname === '/projects') {
        return jsonResponse(200, [{ id: PROJECT_ID, nom: 'API Paiement', role: 'ADMIN' }])
      }
      if (url.pathname === `/projects/${PROJECT_ID}/secrets` && method === 'GET') {
        const env = url.searchParams.get('env')
        return jsonResponse(200, {
          role: 'ADMIN',
          secrets: store.filter((s) => s.env === env).map(({ id, nom }) => ({ id, nom })),
        })
      }
      if (url.pathname === `/projects/${PROJECT_ID}/secrets` && method === 'POST') {
        const body = JSON.parse(options.body)
        if (store.some((s) => s.env === body.env && s.nom === body.nom)) {
          return jsonResponse(409, {
            error: { message: 'Un secret portant ce nom existe déjà dans cet environnement.' },
          })
        }
        const secret = { id: `id-${store.length + 1}`, ...body }
        store.push(secret)
        return jsonResponse(201, { id: secret.id, nom: secret.nom, env: secret.env })
      }
      return jsonResponse(404, { error: { message: 'Route introuvable.' } })
    })
  }

  async function addSecret(user, { nom, env }) {
    await user.click(screen.getByRole('button', { name: /ajouter un secret/i }))
    const dialog = screen.getByRole('dialog')
    await user.click(within(dialog).getByRole('radio', { name: env }))
    await user.type(within(dialog).getByLabelText(/nom du secret/i), nom)
    await user.type(within(dialog).getByLabelText('Valeur', { exact: true }), `valeur-${env}`)
    await user.click(within(dialog).getByRole('button', { name: /^ajouter$/i }))
    return dialog
  }

  it('accepte API_KEY en DEV puis en PROD, chacun dans son onglet', async () => {
    globalThis.fetch = serverWithUniqueness()
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    await screen.findByText(/aucun secret en DEV/i)

    await addSecret(user, { nom: 'API_KEY', env: 'DEV' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    await addSecret(user, { nom: 'API_KEY', env: 'PROD' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.queryByText(/existe déjà/i)).not.toBeInTheDocument()

    const prod = await screen.findByRole('list', { name: /secrets prod/i })
    expect(within(prod).getAllByRole('listitem')).toHaveLength(1)
    await user.click(screen.getByRole('tab', { name: 'DEV' }))
    const dev = await screen.findByRole('list', { name: /secrets dev/i })
    expect(within(dev).getAllByRole('listitem')).toHaveLength(1)

    const posts = globalThis.fetch.mock.calls.filter(([, o]) => o?.method === 'POST')
    expect(posts.map(([, o]) => JSON.parse(o.body).env)).toEqual(['DEV', 'PROD'])
  })

  it('refuse API_KEY une deuxième fois dans le même environnement', async () => {
    globalThis.fetch = serverWithUniqueness()
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    await screen.findByText(/aucun secret en DEV/i)

    await addSecret(user, { nom: 'API_KEY', env: 'DEV' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    const dialog = await addSecret(user, { nom: 'API_KEY', env: 'DEV' })

    expect(await within(dialog).findByText(/existe déjà en DEV/i)).toBeInTheDocument()
  })
})

describe("Changement d'onglet", () => {
  it("n'affiche jamais les secrets de l'onglet précédent pendant le chargement du nouveau", async () => {
    let releaseProd
    const prodReady = new Promise((resolve) => {
      releaseProd = resolve
    })
    globalThis.fetch = vi.fn(async (input) => {
      const url = new URL(input)
      if (url.pathname === '/projects') {
        return jsonResponse(200, [{ id: PROJECT_ID, nom: 'API Paiement', role: 'ADMIN' }])
      }
      if (url.searchParams.get('env') === 'PROD') {
        await prodReady // réponse PROD volontairement lente
        return jsonResponse(200, { role: 'ADMIN', secrets: [{ id: 'p1', nom: 'PROD_ONLY' }] })
      }
      return jsonResponse(200, { role: 'ADMIN', secrets: [{ id: 'd1', nom: 'DEV_ONLY' }] })
    })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)

    await screen.findByRole('list', { name: /secrets dev/i })
    await user.click(screen.getByRole('tab', { name: 'PROD' }))

    expect(screen.getByText(/chargement/i)).toBeInTheDocument()
    expect(screen.queryByText('DEV_ONLY')).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: /secrets prod/i })).not.toBeInTheDocument()

    releaseProd()
    const prod = await screen.findByRole('list', { name: /secrets prod/i })
    expect(within(prod).getByText('PROD_ONLY')).toBeInTheDocument()
  })
})
