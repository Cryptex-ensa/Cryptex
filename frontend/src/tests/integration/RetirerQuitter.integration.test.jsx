import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import App from '../../App'

// Application complète ; seul le réseau est simulé, avec les règles de
// DELETE /projects/:id/members/:userId et POST /projects/:id/leave.

const PROJECT_ID = '3b2efcef-53af-4275-91e5-9eaf90070013'
const ME = 'u1'
const jwtFor = (id) => `x.${btoa(JSON.stringify({ id })).replace(/=+$/, '')}.y`
const HIBA = { id: ME, nom: 'Hiba', email: 'hiba@test.loc', role: 'ADMIN' }
const SALMA = { id: 'u2', nom: 'Salma', email: 'salma@test.loc', role: 'DEVELOPPEUR' }

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function fakeServer(initial) {
  let members = initial.map((m) => ({ ...m }))
  const mine = () => members.find((m) => m.id === ME)
  return vi.fn(async (input, options = {}) => {
    const { pathname } = new URL(input)
    const method = options.method ?? 'GET'
    if (pathname === '/projects') {
      return jsonResponse(200, mine() ? [{ id: PROJECT_ID, nom: 'API Paiement', role: mine().role }] : [])
    }
    if (pathname === `/projects/${PROJECT_ID}/members` && method === 'GET') {
      return jsonResponse(200, { role: mine().role, members })
    }
    if (method === 'DELETE') {
      const userId = pathname.split('/').pop()
      members = members.filter((m) => m.id !== userId)
      return { ok: true, status: 204, json: async () => ({}) }
    }
    if (pathname === `/projects/${PROJECT_ID}/leave` && method === 'POST') {
      const admins = members.filter((m) => m.role === 'ADMIN').length
      if (mine().role === 'ADMIN' && admins === 1) {
        return jsonResponse(409, { error: { message: 'Nommez un autre Admin avant de quitter le projet.' } })
      }
      members = members.filter((m) => m.id !== ME)
      return { ok: true, status: 204, json: async () => ({}) }
    }
    return jsonResponse(404, { error: { message: 'Route introuvable.' } })
  })
}

const calls = (method) => globalThis.fetch.mock.calls.filter(([, o]) => (o?.method ?? 'GET') === method)
const rows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)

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

describe('Retirer un membre (CRY-30)', () => {
  it('un ADMIN retire un membre après confirmation : il disparaît du tableau', async () => {
    globalThis.fetch = fakeServer([HIBA, SALMA])
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Retirer Salma du projet' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Retirer' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Salma a été retiré(e) du projet.')
    await waitFor(() => expect(rows()).toHaveLength(1))
    expect(calls('DELETE')[0][0]).toMatch(new RegExp(`/projects/${PROJECT_ID}/members/u2$`))
  })

  it('Annuler ne retire personne', async () => {
    globalThis.fetch = fakeServer([HIBA, SALMA])
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Retirer Salma du projet' }))
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }))

    expect(calls('DELETE')).toHaveLength(0)
    expect(rows()).toHaveLength(2)
  })

  it('pas de bouton de retrait sur sa propre ligne ni pour un non-ADMIN', async () => {
    globalThis.fetch = fakeServer([HIBA, SALMA])
    renderPage()
    await screen.findByRole('button', { name: 'Retirer Salma du projet' })
    expect(screen.queryByRole('button', { name: 'Retirer Hiba du projet' })).not.toBeInTheDocument()
  })

  it.each(['DEVELOPPEUR', 'LECTEUR'])('un %s ne voit aucun bouton de retrait', async (role) => {
    globalThis.fetch = fakeServer([{ ...HIBA, role }, { ...SALMA, role: 'ADMIN' }])
    renderPage()
    await screen.findByRole('table')
    expect(screen.queryByRole('button', { name: /retirer .* du projet/i })).not.toBeInTheDocument()
  })
})

describe('Quitter un projet (CRY-31)', () => {
  it('un membre quitte le projet : retour à « Vos projets » avec un message, projet absent', async () => {
    globalThis.fetch = fakeServer([{ ...HIBA, role: 'DEVELOPPEUR' }, { ...SALMA, role: 'ADMIN' }])
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Quitter le projet' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitter' }))

    expect(await screen.findByRole('heading', { level: 1, name: /vos projets/i })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Vous avez quitté le projet API Paiement.')
    await waitFor(() => expect(screen.queryByRole('link', { name: 'API Paiement' })).not.toBeInTheDocument())
    expect(calls('POST')[0][0]).toMatch(new RegExp(`/projects/${PROJECT_ID}/leave$`))
  })

  it('le dernier Admin ne peut pas quitter et sait pourquoi', async () => {
    globalThis.fetch = fakeServer([HIBA, SALMA])
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Quitter le projet' }))
    const dialog = screen.getByRole('alertdialog')
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/nommez un autre Admin/i)
    expect(within(dialog).getByRole('button', { name: 'Quitter' })).toBeDisabled()
    expect(calls('POST')).toHaveLength(0)
  })

  it("un Admin parmi d'autres peut quitter", async () => {
    globalThis.fetch = fakeServer([HIBA, { ...SALMA, role: 'ADMIN' }])
    renderPage()

    await userEvent.click(await screen.findByRole('button', { name: 'Quitter le projet' }))
    await userEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Quitter' }))
    expect(await screen.findByRole('heading', { level: 1, name: /vos projets/i })).toBeInTheDocument()
  })
})
