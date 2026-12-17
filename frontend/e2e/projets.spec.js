import { test, expect } from '@playwright/test'

// Tests de bout en bout : le vrai front (http://localhost:5173) parle au vrai backend
// (http://localhost:3000) et à la vraie base. Lancer `docker compose up -d --build` avant.

const API_URL = 'http://localhost:3000'
const MOT_DE_PASSE = 'MotDePasseE2E123!'

function emailUnique() {
  return `e2e.projets.${Date.now()}.${Math.floor(Math.random() * 1e6)}@cryptex.test`
}

async function creerCompte(request) {
  const email = emailUnique()
  const res = await request.post(`${API_URL}/auth/register`, {
    data: { nom: 'E2E Projets', email, motDePasse: MOT_DE_PASSE },
  })
  expect(res.status()).toBe(201)
  return email
}

async function seConnecter(page, email) {
  await page.goto('/connexion')
  await page.getByLabel(/adresse e-mail/i).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE)
  await page.getByRole('button', { name: /déverrouiller/i }).click()
  await expect(page).toHaveURL(/\/projets$/)
}

test.describe('Projets', () => {
  test('un visiteur non connecté est renvoyé vers la connexion', async ({ page }) => {
    await page.goto('/projets')
    await expect(page).toHaveURL(/\/connexion$/)
  })

  test('après connexion, un nouvel utilisateur voit « Vos projets » vide', async ({ page, request }) => {
    const email = await creerCompte(request)
    await seConnecter(page, email)

    await expect(page.getByRole('heading', { name: 'Vos projets' })).toBeVisible()
    await expect(page.getByText(/aucun projet/i)).toBeVisible()
  })

  test('créer un projet : il apparaît en ADMIN et reste après rechargement', async ({ page, request }) => {
    const email = await creerCompte(request)
    await seConnecter(page, email)
    const nom = `Projet E2E ${Date.now()}`

    await page.getByRole('button', { name: /créer un projet/i }).click()
    const dialog = page.getByRole('dialog', { name: /créer un projet/i })
    await expect(dialog).toBeVisible()
    await dialog.getByLabel(/nom du projet/i).fill(nom)
    await dialog.getByRole('button', { name: /^créer$/i }).click()

    await expect(dialog).toBeHidden()
    await expect(page.getByRole('status')).toContainText(nom)
    const carte = page.locator('article', { hasText: nom })
    await expect(carte).toBeVisible()
    await expect(carte.getByText('ADMIN')).toBeVisible()

    await page.reload()
    await expect(page.locator('article', { hasText: nom })).toBeVisible()
  })

  test('les projets apparaissent dans la barre latérale et y mènent', async ({ page, request }) => {
    const email = await creerCompte(request)
    await seConnecter(page, email)
    const nom = `Projet Barre ${Date.now()}`

    await page.getByRole('button', { name: /créer un projet/i }).click()
    await page.getByRole('dialog').getByLabel(/nom du projet/i).fill(nom)
    await page.getByRole('dialog').getByRole('button', { name: /^créer$/i }).click()

    const listeBarre = page.locator('#app-sidebar').getByRole('list', { name: /mes projets/i })
    const lien = listeBarre.getByRole('link', { name: nom })
    await expect(lien).toBeVisible()

    await lien.click()
    await expect(page.getByRole('heading', { level: 1, name: nom })).toBeVisible()
    await expect(
      page.locator('#app-sidebar').getByRole('link', { name: nom })
    ).toHaveAttribute('aria-current', 'page')
  })

  test('un nom vide affiche une erreur et ne crée rien', async ({ page, request }) => {
    const email = await creerCompte(request)
    await seConnecter(page, email)

    await page.getByRole('button', { name: /créer un projet/i }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('button', { name: /^créer$/i }).click()

    await expect(dialog.getByText(/le nom du projet est obligatoire/i)).toBeVisible()
    await dialog.getByRole('button', { name: /annuler/i }).click()
    await expect(page.getByText(/aucun projet/i)).toBeVisible()
  })

  test('un jeton invalide renvoie vers la connexion', async ({ page }) => {
    await page.goto('/connexion')
    await page.evaluate(() => localStorage.setItem('cryptex-token', 'jeton-invalide'))
    await page.goto('/projets')

    await expect(page).toHaveURL(/\/connexion$/)
    expect(await page.evaluate(() => localStorage.getItem('cryptex-token'))).toBeNull()
  })

  test('la déconnexion ramène à la connexion et bloque /projets', async ({ page, request }) => {
    const email = await creerCompte(request)
    await seConnecter(page, email)

    await page.getByRole('button', { name: /se déconnecter/i }).click()
    await expect(page).toHaveURL(/\/connexion$/)

    await page.goto('/projets')
    await expect(page).toHaveURL(/\/connexion$/)
  })

  test('le thème clair / sombre change sur la page projets', async ({ page, request }) => {
    const email = await creerCompte(request)
    await seConnecter(page, email)

    const html = page.locator('html')
    const avant = await html.getAttribute('data-theme')
    await page.getByRole('button', { name: /changer de thème/i }).click()
    await expect(html).not.toHaveAttribute('data-theme', avant ?? '')
  })
})

test.describe('Barre latérale – ordinateur', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('la flèche réduit la barre et le choix reste après rechargement', async ({ page, request }) => {
    const email = await creerCompte(request)
    await seConnecter(page, email)
    const sidebar = page.locator('#app-sidebar')
    const lien = sidebar.getByRole('link', { name: /projets/i })

    await expect(lien).toHaveText('Projets')
    const largeurDepliee = (await sidebar.boundingBox()).width

    await page.getByRole('button', { name: /réduire le menu/i }).click()
    await expect(sidebar).toHaveAttribute('data-collapsed', 'true')
    await expect(lien).toHaveText('')
    await expect.poll(async () => (await sidebar.boundingBox()).width).toBeLessThan(largeurDepliee)

    await page.reload()
    await expect(sidebar).toHaveAttribute('data-collapsed', 'true')

    await page.getByRole('button', { name: /agrandir le menu/i }).click()
    await expect(lien).toHaveText('Projets')
  })

  test("le hamburger n'est pas affiché sur ordinateur", async ({ page, request }) => {
    const email = await creerCompte(request)
    await seConnecter(page, email)
    await expect(page.getByRole('button', { name: /ouvrir le menu/i })).toBeHidden()
  })
})

test.describe('Barre latérale – mobile', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('le hamburger fait glisser le menu, qui se referme', async ({ page, request }) => {
    const email = await creerCompte(request)
    await seConnecter(page, email)
    const sidebar = page.locator('#app-sidebar')
    const burger = page.getByRole('button', { name: /ouvrir le menu/i })

    await expect(sidebar).not.toBeInViewport()

    await burger.click()
    await expect(sidebar).toBeInViewport()
    await expect(burger).toHaveAttribute('aria-expanded', 'true')

    await page.getByRole('button', { name: /fermer le menu/i }).click()
    await expect(sidebar).not.toBeInViewport()

    await burger.click()
    await expect(sidebar).toBeInViewport()
    await page.keyboard.press('Escape')
    await expect(sidebar).not.toBeInViewport()
  })
})
