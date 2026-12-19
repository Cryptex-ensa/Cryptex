import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import App from '../../App'

// Application complète ; seul le réseau est simulé. Le faux serveur reproduit
// GET/POST /projects/:id/members tels que le backend les renvoie.

const PROJECT_ID = '3b2efcef-53af-4275-91e5-9eaf90070013'
const ACCOUNTS = {
  'hiba@test.loc': { id: 'u1', nom: 'Hiba' },
  'salma@test.loc': { id: 'u2', nom: 'Salma' },
}

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function fakeServer({ role = 'ADMIN' } = {}) {
  const members = [{ id: 'u1', nom: 'Hiba', email: 'hiba@test.loc', role }]
  return vi.fn(async (input, options = {}) => {
    const url = new URL(input)
    const method = options.method ?? 'GET'

    if (url.pathname === '/projects' && method === 'GET') {
      return jsonResponse(200, [{ id: PROJECT_ID, nom: 'API Paiement', role }])
    }
    if (url.pathname === `/projects/${PROJECT_ID}/secrets` && method === 'GET') {
      return jsonResponse(200, { role, secrets: [] })
    }
    if (url.pathname === `/projects/${PROJECT_ID}/members` && method === 'GET') {
      return jsonResponse(200, { role, members: [...members] })
    }
    if (url.pathname === `/projects/${PROJECT_ID}/members` && method === 'POST') {
      if (role !== 'ADMIN') return jsonResponse(403, { error: { message: 'Accès refusé.' } })
      const { email, role: newRole } = JSON.parse(options.body)
      const account = ACCOUNTS[email]
      if (!account) return jsonResponse(404, { error: { message: 'Aucun compte avec cet e-mail.' } })
      if (members.some((m) => m.email === email)) {
        return jsonResponse(409, { error: { message: 'Cet utilisateur est déjà membre du projet.' } })
      }
      const member = { ...account, email, role: newRole }
      members.push(member)
      return jsonResponse(201, member)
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

// lignes du tableau, sans la ligne d'en-tête
const memberNames = (table) => within(table).getAllByRole('row').slice(1).map((row) => row.textContent)

beforeEach(async () => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', 'jwt')
  await i18n.changeLanguage('fr')
})

describe('Page projet – membres (CRY-27)', () => {
  it('ouvre la page Membres depuis la page du projet', async () => {
    globalThis.fetch = fakeServer()
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)

    const main = within(screen.getByRole('main'))
    await user.click(await main.findByRole('link', { name: /membres/i }))

    expect(await screen.findByRole('heading', { level: 1, name: /membres/i })).toBeInTheDocument()
    expect(await within(screen.getByRole('main')).findByText(/API Paiement/)).toBeInTheDocument()
    const list = await screen.findByRole('table', { name: /membres du projet/i })
    expect(memberNames(list)).toEqual([expect.stringContaining('hiba@test.loc')])
  })

  it('un ADMIN ajoute un membre, qui apparaît dans la liste', async () => {
    globalThis.fetch = fakeServer()
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}/membres`)

    await user.click(await screen.findByRole('button', { name: /inviter un membre/i }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText(/e-mail/i), 'salma@test.loc')
    await user.selectOptions(within(dialog).getByLabelText(/rôle/i), 'LECTEUR')
    await user.click(within(dialog).getByRole('button', { name: /^ajouter$/i }))

    expect(await screen.findByRole('status')).toHaveTextContent(/Salma a été ajouté\(e\) comme Lecteur/i)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(memberNames(screen.getByRole('table', { name: /membres du projet/i }))).toEqual([
        expect.stringContaining('hiba@test.loc'),
        expect.stringContaining('salma@test.loc'),
      ])
    )
  })

  it('affiche les erreurs « compte inconnu » et « déjà membre »', async () => {
    globalThis.fetch = fakeServer()
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}/membres`)

    await user.click(await screen.findByRole('button', { name: /inviter un membre/i }))
    const dialog = screen.getByRole('dialog')
    const email = within(dialog).getByLabelText(/e-mail/i)
    const submit = within(dialog).getByRole('button', { name: /^ajouter$/i })

    await user.type(email, 'inconnu@test.loc')
    await user.click(submit)
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/aucun compte/i)

    await user.clear(email)
    await user.type(email, 'hiba@test.loc')
    await user.click(submit)
    await waitFor(() => expect(within(dialog).getByRole('alert')).toHaveTextContent(/déjà membre/i))
  })

  it.each(['DEVELOPPEUR', 'LECTEUR'])("un %s voit les membres mais pas le bouton d'ajout", async (role) => {
    globalThis.fetch = fakeServer({ role })
    renderAt(`/projets/${PROJECT_ID}/membres`)

    expect(await screen.findByRole('table', { name: /membres du projet/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /inviter un membre/i })).not.toBeInTheDocument()
  })

  it("affiche « accès refusé » pour un projet dont on n'est pas membre", async () => {
    globalThis.fetch = vi.fn(async (input) => {
      const url = new URL(input)
      if (url.pathname === '/projects') return jsonResponse(200, [])
      return jsonResponse(403, { error: { message: 'Accès refusé au projet.' } })
    })
    renderAt(`/projets/${PROJECT_ID}/membres`)

    expect(await screen.findByText(/accès refusé/i)).toBeInTheDocument()
  })

  it('renvoie vers la connexion si le jeton a expiré', async () => {
    globalThis.fetch = vi.fn(async () => jsonResponse(401, { error: { message: 'Jeton expiré.' } }))
    renderAt(`/projets/${PROJECT_ID}/membres`)

    expect(await screen.findByRole('heading', { name: /content de vous revoir/i })).toBeInTheDocument()
    expect(localStorage.getItem('cryptex-token')).toBeNull()
  })
})

describe('Page membres – maquette « Membres et rôles »', () => {
  // Jeton au format JWT dont la charge utile est { id: 'u1' } (comme celui du backend).
  const jwtFor = (id) => `x.${btoa(JSON.stringify({ id })).replace(/=+$/, '')}.y`

  it('affiche le titre, le nombre de membres, la légende des rôles et le fil d’Ariane', async () => {
    globalThis.fetch = fakeServer()
    renderAt(`/projets/${PROJECT_ID}/membres`)

    expect(await screen.findByRole('heading', { level: 1, name: 'Membres et rôles' })).toBeInTheDocument()
    expect(await screen.findByText('1 membre dans ce projet')).toBeInTheDocument()

    const legend = screen.getByRole('list', { name: /rôles/i })
    expect(within(legend).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Admin — accès complet/),
      expect.stringMatching(/^Développeur — lecture\/écriture/),
      expect.stringMatching(/^Lecteur — consultation seule/),
    ])

    const crumb = within(screen.getByRole('navigation', { name: /fil d'ariane/i }))
    expect(crumb.getByRole('link', { name: 'Vos projets' })).toHaveAttribute('href', '/projets')
    expect(await crumb.findByRole('link', { name: 'API Paiement' })).toHaveAttribute('href', `/projets/${PROJECT_ID}`)

    const headers = within(screen.getByRole('table')).getAllByRole('columnheader').map((th) => th.textContent)
    expect(headers.slice(0, 2)).toEqual(['Membre', 'Rôle'])
    expect(headers).not.toContain('Ajouté le') // le backend ne renvoie pas encore la date
  })

  it('marque « Vous » sur la ligne de l’utilisateur connecté uniquement', async () => {
    localStorage.setItem('cryptex-token', jwtFor('u1'))
    globalThis.fetch = fakeServer()
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}/membres`)

    await user.click(await screen.findByRole('button', { name: /inviter un membre/i }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText(/e-mail/i), 'salma@test.loc')
    await user.click(within(dialog).getByRole('button', { name: /^ajouter$/i }))

    await screen.findByText('2 membres dans ce projet')
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    expect(rows[0]).toHaveTextContent('Vous')
    expect(rows[1]).not.toHaveTextContent('Vous')
  })
})
