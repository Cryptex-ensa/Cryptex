import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import App from '../../App'

// Application complète ; seul le réseau est simulé. Le faux serveur reproduit
// GET /projects/:id/audit tel que le backend le renvoie : { actions, total },
// du plus récent au plus ancien, 403 pour un non-ADMIN.

const PROJECT_ID = '3b2efcef-53af-4275-91e5-9eaf90070013'
const HIBA = { id: 'u1', nom: 'Hiba', email: 'hiba@test.loc' }
const SALMA = { id: 'u2', nom: 'Salma', email: 'salma@test.loc' }

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function line(i, extra = {}) {
  return {
    id: `a${i}`,
    type: 'AJOUT_SECRET',
    cible: `CLE_${i}`,
    environnement: 'DEV',
    detail: null,
    resultat: 'REUSSI',
    dateHeure: new Date(Date.UTC(2026, 11, 24, 10, 0, 0) - i * 60000).toISOString(),
    auteur: HIBA,
    ...extra,
  }
}

function fakeServer({ role = 'ADMIN', actions = [], status = 200 } = {}) {
  return vi.fn(async (input) => {
    const url = new URL(input)
    if (url.pathname === '/projects') {
      return jsonResponse(200, [{ id: PROJECT_ID, nom: 'API Paiement', role }])
    }
    if (url.pathname === `/projects/${PROJECT_ID}/secrets`) {
      return jsonResponse(200, { role, secrets: [] })
    }
    if (url.pathname === `/projects/${PROJECT_ID}/audit`) {
      if (status !== 200) return jsonResponse(status, { error: { message: 'Erreur.' } })
      if (role !== 'ADMIN') {
        return jsonResponse(403, { error: { message: 'Accès refusé : seul un Admin peut consulter le journal.' } })
      }
      const page = Number(url.searchParams.get('page') ?? 1)
      const limite = Number(url.searchParams.get('limite') ?? 50)
      return jsonResponse(200, { actions: actions.slice((page - 1) * limite, page * limite), total: actions.length })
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

const rows = (table) => within(table).getAllByRole('row').slice(1)

beforeEach(async () => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', 'jwt')
  await i18n.changeLanguage('fr')
})

describe("Journal d'audit (CRY-32)", () => {
  it("un ADMIN ouvre le journal depuis la page du projet et voit les actions du backend", async () => {
    globalThis.fetch = fakeServer({
      actions: [
        line(1, { type: 'REVELATION_SECRET', cible: 'STRIPE_KEY', environnement: 'PROD', auteur: SALMA }),
        line(2, { type: 'AJOUT_MEMBRE', cible: 'salma@test.loc', environnement: null }),
        line(3, { type: 'MODIFICATION_SECRET', cible: 'DB_URL', resultat: 'REFUSE', auteur: SALMA }),
      ],
    })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}`)

    const main = within(screen.getByRole('main'))
    await user.click(await main.findByRole('link', { name: /journal d'audit/i }))

    expect(await screen.findByRole('heading', { level: 1, name: /journal d'audit/i })).toBeInTheDocument()
    const table = await screen.findByRole('table', { name: /actions du journal/i })
    const [first, second, third] = rows(table)
    expect(rows(table)).toHaveLength(3)
    expect(first).toHaveTextContent('Salma')
    expect(first).toHaveTextContent('Révélation de secret')
    expect(first).toHaveTextContent('STRIPE_KEY')
    expect(first).toHaveTextContent('PROD')
    expect(first).toHaveTextContent('Réussi')
    expect(second).toHaveTextContent('Ajout de membre')
    expect(second).toHaveTextContent('—') // pas d'environnement
    expect(third).toHaveTextContent('Refusé')
    expect(screen.getByText('3 actions enregistrées')).toBeInTheDocument()
  })

  it("aucune valeur de secret n'apparaît : seulement le nom (cible)", async () => {
    globalThis.fetch = fakeServer({ actions: [line(1, { type: 'REVELATION_SECRET', cible: 'STRIPE_KEY' })] })
    renderAt(`/projets/${PROJECT_ID}/journal`)
    const table = await screen.findByRole('table', { name: /actions du journal/i })
    expect(table).toHaveTextContent('STRIPE_KEY')
    expect(table.textContent).not.toMatch(/sk_live|valeur/i)
  })

  it("affiche un message quand le journal est vide", async () => {
    globalThis.fetch = fakeServer({ actions: [] })
    renderAt(`/projets/${PROJECT_ID}/journal`)
    expect(await screen.findByText(/aucune action enregistrée/i)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('pagine par 50 : page suivante puis précédente', async () => {
    const actions = Array.from({ length: 60 }, (_, i) => line(i + 1))
    globalThis.fetch = fakeServer({ actions })
    const user = userEvent.setup()
    renderAt(`/projets/${PROJECT_ID}/journal`)

    let table = await screen.findByRole('table', { name: /actions du journal/i })
    expect(rows(table)).toHaveLength(50)
    expect(screen.getByText('1–50 sur 60')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Précédent' })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Suivant' }))
    expect(await screen.findByText('51–60 sur 60')).toBeInTheDocument()
    table = screen.getByRole('table', { name: /actions du journal/i })
    expect(rows(table)).toHaveLength(10)
    expect(rows(table)[0]).toHaveTextContent('CLE_51')
    expect(screen.getByRole('button', { name: 'Suivant' })).toBeDisabled()
    const lastCall = globalThis.fetch.mock.calls.map(([u]) => new URL(u)).filter((u) => u.pathname.endsWith('/audit')).at(-1)
    expect(lastCall.searchParams.get('page')).toBe('2')

    await user.click(screen.getByRole('button', { name: 'Précédent' }))
    expect(await screen.findByText('1–50 sur 60')).toBeInTheDocument()
  })

  it("pas de pagination quand tout tient sur une page", async () => {
    globalThis.fetch = fakeServer({ actions: [line(1)] })
    renderAt(`/projets/${PROJECT_ID}/journal`)
    await screen.findByRole('table', { name: /actions du journal/i })
    expect(screen.queryByRole('navigation', { name: /pages du journal/i })).not.toBeInTheDocument()
  })

  it.each(['DEVELOPPEUR', 'LECTEUR'])('un %s voit « accès refusé » (403) et aucun lien vers le journal', async (role) => {
    globalThis.fetch = fakeServer({ role, actions: [line(1)] })
    renderAt(`/projets/${PROJECT_ID}/journal`)
    expect(await screen.findByText('Accès refusé')).toBeInTheDocument()
    expect(screen.getByText(/seul un admin du projet/i)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /journal d'audit/i })).not.toBeInTheDocument()
  })

  it("401 : retour à la connexion et jeton supprimé", async () => {
    globalThis.fetch = fakeServer({ status: 401 })
    renderAt(`/projets/${PROJECT_ID}/journal`)
    expect(await screen.findByRole('heading', { name: /content de vous revoir/i })).toBeInTheDocument()
    expect(localStorage.getItem('cryptex-token')).toBeNull()
  })

  it('erreur serveur : message d’erreur', async () => {
    globalThis.fetch = fakeServer({ status: 500 })
    renderAt(`/projets/${PROJECT_ID}/journal`)
    expect(await screen.findByText(/impossible de charger le journal/i)).toBeInTheDocument()
  })

  it("la barre latérale montre « Journal d'audit » sous le projet ouvert pour un ADMIN", async () => {
    globalThis.fetch = fakeServer({ actions: [line(1)] })
    renderAt(`/projets/${PROJECT_ID}/journal`)
    const sections = await screen.findByRole('list', { name: /sections du projet api paiement/i })
    const link = within(sections).getByRole('link', { name: /journal d'audit/i })
    expect(link).toHaveAttribute('href', `/projets/${PROJECT_ID}/journal`)
    expect(link).toHaveAttribute('aria-current', 'page')
  })
})
