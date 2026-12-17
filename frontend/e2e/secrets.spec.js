import { test, expect } from '@playwright/test'

// Bout en bout : vrai front (5173) + vrai backend (3000) + vraie base.
// Aucune donnée simulée : comptes, projets et secrets sont créés par l'API réelle.
// Note : aucune route ne permet encore d'ajouter un membre à un projet,
// donc les rôles DÉVELOPPEUR / LECTEUR sont couverts par les tests d'intégration.

const API_URL = 'http://localhost:3000'
const MOT_DE_PASSE = 'MotDePasseE2E123!'

function unique(prefix) {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`
}

async function creerCompte(request) {
  const email = `${unique('e2e.secrets')}@cryptex.test`
  const res = await request.post(`${API_URL}/auth/register`, {
    data: { nom: 'E2E Secrets', email, motDePasse: MOT_DE_PASSE },
  })
  expect(res.status()).toBe(201)
  return email
}

async function jeton(request, email) {
  const res = await request.post(`${API_URL}/auth/login`, { data: { email, motDePasse: MOT_DE_PASSE } })
  expect(res.ok()).toBeTruthy()
  return (await res.json()).jeton
}

async function creerProjet(request, email, nom) {
  const res = await request.post(`${API_URL}/projects`, {
    headers: { Authorization: `Bearer ${await jeton(request, email)}` },
    data: { nom },
  })
  expect(res.status()).toBe(201)
  return res.json()
}

async function seConnecter(page, email) {
  await page.goto('/connexion')
  await page.getByLabel(/adresse e-mail/i).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE)
  await page.getByRole('button', { name: /déverrouiller/i }).click()
  await expect(page).toHaveURL(/\/projets$/)
}

async function ajouterSecret(page, { nom, valeur, env }) {
  await page.getByRole('button', { name: /ajouter un secret/i }).click()
  const dialog = page.getByRole('dialog', { name: /ajouter un secret/i })
  await dialog.locator('label', { hasText: new RegExp(`^${env}$`) }).click()
  await dialog.getByLabel(/nom du secret/i).fill(nom)
  await dialog.getByLabel('Valeur', { exact: true }).fill(valeur)
  await dialog.getByRole('button', { name: /^ajouter$/i }).click()
  return dialog
}

test.describe('Secrets d’un projet', () => {
  test('ouvrir un projet depuis la liste affiche sa page vide', async ({ page, request }) => {
    const email = await creerCompte(request)
    const projet = await creerProjet(request, email, unique('Projet'))
    await seConnecter(page, email)

    await page.getByRole('main').getByRole('link', { name: projet.nom }).click()

    await expect(page).toHaveURL(new RegExp(`/projets/${projet.id}$`))
    await expect(page.getByRole('heading', { level: 1, name: projet.nom })).toBeVisible()
    await expect(page.getByText('ADMIN')).toBeVisible()
    await expect(page.getByText(/aucun secret en DEV/i)).toBeVisible()
  })

  test('ajouter un secret : il apparaît, sa valeur n’est jamais affichée, il reste après rechargement', async ({ page, request }) => {
    const email = await creerCompte(request)
    const projet = await creerProjet(request, email, unique('Projet'))
    await seConnecter(page, email)
    await page.goto(`/projets/${projet.id}`)
    const valeur = unique('valeur-tres-secrete')

    const dialog = await ajouterSecret(page, { nom: 'DATABASE_URL', valeur, env: 'DEV' })

    await expect(dialog).toBeHidden()
    await expect(page.getByRole('status')).toContainText('DATABASE_URL')
    const liste = page.getByRole('list', { name: /secrets dev/i })
    await expect(liste.getByText('DATABASE_URL')).toBeVisible()
    await expect(liste.getByText(/modifié récemment/i)).toHaveCount(0)
    await expect(page.getByText(valeur)).toHaveCount(0)

    await page.reload()
    await expect(page.getByRole('list', { name: /secrets dev/i }).getByText('DATABASE_URL')).toBeVisible()
  })

  test('un secret ajouté en PROD bascule sur l’onglet PROD et n’apparaît pas en DEV', async ({ page, request }) => {
    const email = await creerCompte(request)
    const projet = await creerProjet(request, email, unique('Projet'))
    await seConnecter(page, email)
    await page.goto(`/projets/${projet.id}`)

    await ajouterSecret(page, { nom: 'STRIPE_KEY', valeur: 'sk_live_e2e', env: 'PROD' })

    await expect(page).toHaveURL(/env=PROD/)
    await expect(page.getByRole('tab', { name: 'PROD' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('list', { name: /secrets prod/i }).getByText('STRIPE_KEY')).toBeVisible()

    await page.getByRole('tab', { name: 'DEV' }).click()
    await expect(page.getByText(/aucun secret en DEV/i)).toBeVisible()
  })

  test('le même nom dans le même environnement est refusé (409)', async ({ page, request }) => {
    const email = await creerCompte(request)
    const projet = await creerProjet(request, email, unique('Projet'))
    await seConnecter(page, email)
    await page.goto(`/projets/${projet.id}`)

    await ajouterSecret(page, { nom: 'API_KEY', valeur: 'a', env: 'TEST' })
    await expect(page.getByRole('list', { name: /secrets test/i }).getByText('API_KEY')).toBeVisible()

    const dialog = await ajouterSecret(page, { nom: 'API_KEY', valeur: 'b', env: 'TEST' })
    await expect(dialog.getByText(/existe déjà en TEST/i)).toBeVisible()
    await dialog.getByRole('button', { name: /annuler/i }).click()
    await expect(page.getByRole('list', { name: /secrets test/i }).getByRole('listitem')).toHaveCount(1)
  })

  test('la recherche filtre par nom', async ({ page, request }) => {
    const email = await creerCompte(request)
    const projet = await creerProjet(request, email, unique('Projet'))
    await seConnecter(page, email)
    await page.goto(`/projets/${projet.id}`)
    const liste = page.getByRole('list', { name: /secrets dev/i })
    await ajouterSecret(page, { nom: 'API_KEY', valeur: 'a', env: 'DEV' })
    await expect(liste.getByText('API_KEY')).toBeVisible()
    await ajouterSecret(page, { nom: 'DB_PASSWORD', valeur: 'b', env: 'DEV' })
    await expect(liste.getByText('DB_PASSWORD')).toBeVisible()

    await page.getByRole('searchbox', { name: /rechercher un secret/i }).fill('db')
    await expect(liste.getByText('API_KEY')).toBeHidden()
    await expect(liste.getByText('DB_PASSWORD')).toBeVisible()

    await page.getByRole('searchbox').fill('introuvable')
    await expect(page.getByText(/aucun secret ne correspond/i)).toBeVisible()
  })

  test('un utilisateur non membre ne peut pas voir le projet d’un autre', async ({ page, request }) => {
    const proprietaire = await creerCompte(request)
    const projet = await creerProjet(request, proprietaire, unique('Projet privé'))
    const intrus = await creerCompte(request)
    await seConnecter(page, intrus)

    await page.goto(`/projets/${projet.id}`)

    await expect(page.getByText(/introuvable ou accès refusé/i)).toBeVisible()
    await expect(page.getByRole('button', { name: /ajouter un secret/i })).toHaveCount(0)
  })
})
