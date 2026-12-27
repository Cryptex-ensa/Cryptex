import { test, expect } from '@playwright/test'

// Bout en bout (CRY-32) : vrai front (5173) + vrai backend (3000) + vraie base.
// Les actions sont faites par l'API réelle, puis lues dans la page « Journal d'audit ».

const API_URL = 'http://localhost:3000'
const MOT_DE_PASSE = 'MotDePasseE2E123!'

function unique(prefix) {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`
}

async function creerCompte(request, nom) {
  const email = `${unique('e2e.journal')}@cryptex.test`
  const res = await request.post(`${API_URL}/auth/register`, { data: { nom, email, motDePasse: MOT_DE_PASSE } })
  expect(res.status()).toBe(201)
  return email
}

async function jeton(request, email) {
  const res = await request.post(`${API_URL}/auth/login`, { data: { email, motDePasse: MOT_DE_PASSE } })
  expect(res.ok()).toBeTruthy()
  return (await res.json()).jeton
}

async function api(request, email, method, path, data) {
  const res = await request.fetch(`${API_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${await jeton(request, email)}` },
    data,
  })
  expect(res.ok(), `${method} ${path} → ${res.status()}`).toBeTruthy()
  return res.status() === 204 ? null : res.json()
}

async function seConnecter(page, email) {
  await page.goto('/connexion')
  await page.getByLabel(/adresse e-mail/i).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE)
  await page.getByRole('button', { name: /déverrouiller/i }).click()
  await expect(page).toHaveURL(/\/projets$/)
}

const journal = (page) => page.getByRole('table', { name: /actions du journal/i })
const lignes = (page) => journal(page).locator('tbody tr')

test.describe("Journal d'audit (CRY-32)", () => {
  test("un ADMIN voit les vraies actions du projet, de la plus récente à la plus ancienne", async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin Journal')
    const dev = await creerCompte(request, 'Dev Journal')
    const projet = await api(request, admin, 'POST', '/projects', { nom: unique('Journal') })
    await api(request, admin, 'POST', `/projects/${projet.id}/secrets`, {
      nom: 'STRIPE_KEY',
      valeur: 'sk_e2e_ne_doit_pas_apparaitre',
      env: 'PROD',
    })
    await api(request, admin, 'POST', `/projects/${projet.id}/members`, { email: dev, role: 'DEVELOPPEUR' })

    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}`)
    await page.getByRole('main').getByRole('link', { name: /journal d'audit/i }).click()
    await expect(page).toHaveURL(new RegExp(`/projets/${projet.id}/journal$`))

    await expect(lignes(page)).toHaveCount(3)
    await expect(lignes(page).nth(0)).toContainText('Ajout de membre')
    await expect(lignes(page).nth(0)).toContainText(dev)
    await expect(lignes(page).nth(1)).toContainText('Ajout de secret')
    await expect(lignes(page).nth(1)).toContainText('STRIPE_KEY')
    await expect(lignes(page).nth(1)).toContainText('PROD')
    await expect(lignes(page).nth(2)).toContainText('Création du projet')
    await expect(journal(page)).not.toContainText('sk_e2e_ne_doit_pas_apparaitre')

    // La consultation elle-même est enregistrée : elle apparaît au rechargement.
    await page.reload()
    await expect(lignes(page).nth(0)).toContainText('Consultation du journal')
  })

  test('une action refusée apparaît comme « Refusé »', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin Refus')
    const lecteur = await creerCompte(request, 'Lecteur Refus')
    const projet = await api(request, admin, 'POST', '/projects', { nom: unique('Refus') })
    await api(request, admin, 'POST', `/projects/${projet.id}/members`, { email: lecteur, role: 'LECTEUR' })
    // Le lecteur tente d'ajouter un secret : le backend refuse et l'enregistre.
    const res = await request.post(`${API_URL}/projects/${projet.id}/secrets`, {
      headers: { Authorization: `Bearer ${await jeton(request, lecteur)}` },
      data: { nom: 'INTRUS', valeur: 'x', env: 'DEV' },
    })
    expect(res.status()).toBe(403)

    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}/journal`)
    const refus = lignes(page).filter({ hasText: 'INTRUS' })
    await expect(refus).toContainText('Refusé')
    await expect(refus).toContainText('Lecteur Refus')
  })

  test("un DÉVELOPPEUR n'a pas de lien et voit « accès refusé »", async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin Acces')
    const dev = await creerCompte(request, 'Dev Acces')
    const projet = await api(request, admin, 'POST', '/projects', { nom: unique('Acces') })
    await api(request, admin, 'POST', `/projects/${projet.id}/members`, { email: dev, role: 'DEVELOPPEUR' })

    await seConnecter(page, dev)
    await page.goto(`/projets/${projet.id}`)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(projet.nom)
    await expect(page.getByRole('link', { name: /journal d'audit/i })).toHaveCount(0)

    await page.goto(`/projets/${projet.id}/journal`)
    await expect(page.getByText('Accès refusé')).toBeVisible()
    await expect(journal(page)).toHaveCount(0)
  })

  test("la barre latérale mène au journal du projet ouvert", async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin Barre')
    const projet = await api(request, admin, 'POST', '/projects', { nom: unique('Barre') })

    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}`)
    const sections = page.getByRole('list', { name: new RegExp(`sections du projet`, 'i') })
    await sections.getByRole('link', { name: /journal d'audit/i }).click()
    await expect(page).toHaveURL(new RegExp(`/projets/${projet.id}/journal$`))
    await expect(lignes(page).first()).toContainText('Création du projet')
  })
})
