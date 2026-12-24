import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import App from '../../App'

// CRY-28 – alerte « secrets à changer » sur la page du projet. Seul le réseau est simulé :
// comme le backend, modifier un secret le retire de l'alerte, et l'alerte vide disparaît.

const PROJECT_ID = '3b2efcef-53af-4275-91e5-9eaf90070013'
const SALMA = { id: 'u2', nom: 'Salma', email: 'salma@test.loc' }

const jsonResponse = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

function fakeServer({ role = 'ADMIN', alertes = [], alertStatus = 200 } = {}) {
  let state = structuredClone(alertes)
  const secrets = { DEV: [{ id: 's2', nom: 'DB_URL' }], PROD: [{ id: 's1', nom: 'STRIPE_KEY' }] }
  return vi.fn(async (input, options = {}) => {
    const url = new URL(input)
    const method = options.method ?? 'GET'
    if (url.pathname === '/projects') return jsonResponse(200, [{ id: PROJECT_ID, nom: 'API Paiement', role }])
    if (url.pathname === `/projects/${PROJECT_ID}/secrets` && method === 'GET') {
      return jsonResponse(200, { role, secrets: secrets[url.searchParams.get('env')] ?? [] })
    }
    if (url.pathname === `/projects/${PROJECT_ID}/alertes`) {
      if (alertStatus !== 200) return jsonResponse(alertStatus, { error: { message: 'Erreur.' } })
      if (role !== 'ADMIN') return jsonResponse(403, { error: { message: 'Accès refusé.' } })
      return jsonResponse(200, { alertes: state })
    }
    const put = url.pathname.match(/\/secrets\/([^/]+)$/)
    if (put && method === 'PUT') {
      state = state
        .map((a) => ({ ...a, secrets: a.secrets.filter((s) => s.id !== put[1]) }))
        .filter((a) => a.secrets.length > 0)
      return jsonResponse(200, { id: put[1], nom: 'DB_URL', env: 'DEV', modifieLe: new Date().toISOString() })
    }
    return jsonResponse(404, { error: { message: 'Route introuvable.' } })
  })
}

const ALERTE = {
  id: 'a1',
  dateCreation: '2026-12-24T10:00:00.000Z',
  utilisateur: SALMA,
  secrets: [{ id: 's2', nom: 'DB_URL', env: 'DEV' }, { id: 's1', nom: 'STRIPE_KEY', env: 'PROD' }],
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  )
}

beforeEach(async () => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', 'jwt')
  await i18n.changeLanguage('fr')
})

describe('Alerte après un départ (CRY-28)', () => {
  it("un ADMIN voit qui est parti et les secrets à changer, avec un lien vers leur onglet", async () => {
    globalThis.fetch = fakeServer({ alertes: [ALERTE] })
    renderAt(`/projets/${PROJECT_ID}`)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('2 secrets à changer après le départ de Salma')
    expect(alert).toHaveTextContent('salma@test.loc')
    const list = within(alert).getByRole('list', { name: /secrets à changer après le départ de salma/i })
    const links = within(list).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual(['DB_URLDEV', 'STRIPE_KEYPROD'])
    expect(links[1]).toHaveAttribute('href', `/projets/${PROJECT_ID}?env=PROD`)
  })

  it('cliquer sur un secret de l’alerte ouvre son onglet', async () => {
    globalThis.fetch = fakeServer({ alertes: [ALERTE] })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)
    await user.click(await screen.findByRole('link', { name: /STRIPE_KEY/ }))
    expect(await screen.findByRole('tab', { name: 'PROD' })).toHaveAttribute('aria-selected', 'true')
  })

  it("modifier un secret le retire de l'alerte ; l'alerte disparaît quand il n'en reste plus", async () => {
    const one = { ...ALERTE, secrets: [{ id: 's2', nom: 'DB_URL', env: 'DEV' }] }
    globalThis.fetch = fakeServer({ alertes: [one] })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)

    expect(await screen.findByRole('alert')).toHaveTextContent('1 secret à changer après le départ de Salma')
    const row = within(await screen.findByRole('list', { name: 'Secrets DEV' })).getByRole('listitem')
    await user.click(within(row).getByRole('button', { name: /modifier/i }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText(/nouvelle valeur/i), 'nouvelle-valeur')
    await user.click(within(dialog).getByRole('button', { name: /enregistrer|modifier/i }))

    await vi.waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })

  it('un retrait sans secret révélé affiche « aucun secret à changer »', async () => {
    globalThis.fetch = fakeServer({ alertes: [{ ...ALERTE, secrets: [] }] })
    renderAt(`/projets/${PROJECT_ID}`)
    expect(await screen.findByText(/salma a quitté le projet le .* : aucun secret à changer/i)).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it.each(['DEVELOPPEUR', 'LECTEUR'])("un %s ne voit pas l'alerte et ne la demande pas", async (role) => {
    globalThis.fetch = fakeServer({ role, alertes: [ALERTE] })
    renderAt(`/projets/${PROJECT_ID}`)
    await screen.findByRole('list', { name: 'Secrets DEV' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    const calls = globalThis.fetch.mock.calls.map(([u]) => new URL(u).pathname)
    expect(calls).not.toContain(`/projects/${PROJECT_ID}/alertes`)
  })

  it("aucune alerte : rien n'est affiché ; une erreur serveur ne casse pas la page", async () => {
    globalThis.fetch = fakeServer({ alertStatus: 500 })
    renderAt(`/projets/${PROJECT_ID}`)
    await screen.findByRole('list', { name: 'Secrets DEV' })
    expect(screen.queryByRole('region', { name: /alertes de sécurité/i })).not.toBeInTheDocument()
  })
})
