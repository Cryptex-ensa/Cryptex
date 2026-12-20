import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import App from '../../App'

// Application complète ; seul le réseau est simulé. Le faux serveur applique les mêmes
// règles que PUT /projects/:id/members/:userId (ADMIN seulement, dernier ADMIN protégé).

const PROJECT_ID = '3b2efcef-53af-4275-91e5-9eaf90070013'
const ME = 'u1'
const jwtFor = (id) => `x.${btoa(JSON.stringify({ id })).replace(/=+$/, '')}.y`

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

const HIBA = { id: ME, nom: 'Hiba', email: 'hiba@test.loc', role: 'ADMIN' }
const SALMA = { id: 'u2', nom: 'Salma', email: 'salma@test.loc', role: 'DEVELOPPEUR' }

function fakeServer(initial, { onPut } = {}) {
  let members = initial.map((m) => ({ ...m }))
  const myRole = () => members.find((m) => m.id === ME).role
  return vi.fn(async (input, options = {}) => {
    const { pathname } = new URL(input)
    const method = options.method ?? 'GET'

    if (pathname === '/projects') return jsonResponse(200, [{ id: PROJECT_ID, nom: 'API Paiement', role: myRole() }])
    if (pathname === `/projects/${PROJECT_ID}/members` && method === 'GET') {
      return jsonResponse(200, { role: myRole(), members })
    }
    if (method === 'PUT') {
      const forced = onPut?.()
      if (forced) return forced
      const userId = pathname.split('/').pop()
      const { role } = JSON.parse(options.body)
      const target = members.find((m) => m.id === userId)
      if (target.role === 'ADMIN' && members.filter((m) => m.role === 'ADMIN').length === 1) {
        return jsonResponse(409, { error: { message: 'Un projet doit toujours avoir au moins un Admin.' } })
      }
      members = members.map((m) => (m.id === userId ? { ...m, role } : m))
      return jsonResponse(200, { utilisateurId: userId, role })
    }
    return jsonResponse(404, { error: { message: 'Route introuvable.' } })
  })
}

const puts = () => globalThis.fetch.mock.calls.filter(([, o]) => o?.method === 'PUT')
const roleOf = (nom) => screen.findByRole('combobox', { name: `Rôle de ${nom}` })

function renderPage() {
  render(
    <MemoryRouter initialEntries={[`/projets/${PROJECT_ID}/membres`]}>
      <App />
    </MemoryRouter>
  )
}

beforeEach(async () => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', jwtFor(ME))
  await i18n.changeLanguage('fr')
})

describe('Page membres – changer un rôle (CRY-29)', () => {
  it("un ADMIN change le rôle d'un membre : requête envoyée, tableau à jour", async () => {
    globalThis.fetch = fakeServer([HIBA, SALMA])
    renderPage()

    await userEvent.selectOptions(await roleOf('Salma'), 'LECTEUR')

    expect(await screen.findByRole('status')).toHaveTextContent('Salma a maintenant le rôle LECTEUR.')
    expect(await roleOf('Salma')).toHaveValue('LECTEUR')
    expect(puts()).toHaveLength(1)
    const [url, options] = puts()[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/members/u2$`))
    expect(JSON.parse(options.body)).toEqual({ role: 'LECTEUR' })
  })

  it('verrouille le dernier ADMIN, puis le déverrouille quand un second ADMIN est nommé', async () => {
    globalThis.fetch = fakeServer([HIBA, SALMA])
    renderPage()

    expect(await roleOf('Hiba')).toBeDisabled()
    await userEvent.selectOptions(await roleOf('Salma'), 'ADMIN')
    await waitFor(async () => expect(await roleOf('Hiba')).toBeEnabled())
  })

  it('demande confirmation avant de changer son propre rôle ; Annuler ne change rien', async () => {
    globalThis.fetch = fakeServer([HIBA, { ...SALMA, role: 'ADMIN' }])
    renderPage()

    await userEvent.selectOptions(await roleOf('Hiba'), 'LECTEUR')
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Annuler' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(puts()).toHaveLength(0)
    expect(await roleOf('Hiba')).toHaveValue('ADMIN')
  })

  it("après avoir abandonné son rôle d'ADMIN, les actions d'administration disparaissent", async () => {
    globalThis.fetch = fakeServer([HIBA, { ...SALMA, role: 'ADMIN' }])
    renderPage()

    await userEvent.selectOptions(await roleOf('Hiba'), 'DEVELOPPEUR')
    await userEvent.click(screen.getByRole('button', { name: 'Changer mon rôle' }))

    await waitFor(() => expect(screen.queryByRole('combobox')).not.toBeInTheDocument())
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /inviter un membre/i })).not.toBeInTheDocument()
    expect(within(screen.getByRole('table')).getByText('DÉVELOPPEUR')).toBeInTheDocument()
  })

  it.each(['DEVELOPPEUR', 'LECTEUR'])('un %s voit les rôles sans pouvoir les changer', async (role) => {
    globalThis.fetch = fakeServer([{ ...HIBA, role }, { ...SALMA, role: 'ADMIN' }])
    renderPage()

    expect(within(await screen.findByRole('table')).getByText('ADMIN')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it.each([
    [409, /au moins un Admin/i],
    [404, /n'est plus membre/i],
    [403, /seul un admin/i],
    [500, /erreur lors du changement/i],
  ])("affiche un message clair pour une erreur %i et garde l'ancien rôle", async (status, message) => {
    globalThis.fetch = fakeServer([HIBA, SALMA], { onPut: () => jsonResponse(status, {}) })
    renderPage()

    await userEvent.selectOptions(await roleOf('Salma'), 'LECTEUR')

    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(await roleOf('Salma')).toHaveValue('DEVELOPPEUR')
  })

  it('renvoie vers la connexion si le jeton a expiré (401)', async () => {
    globalThis.fetch = fakeServer([HIBA, SALMA], { onPut: () => jsonResponse(401, {}) })
    renderPage()

    await userEvent.selectOptions(await roleOf('Salma'), 'LECTEUR')
    expect(await screen.findByRole('heading', { name: /content de vous revoir/i })).toBeInTheDocument()
  })
})
