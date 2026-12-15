import { test, expect } from '@playwright/test'

function emailUnique() {
  return `e2e.${Date.now()}@cryptex.test`
}

test('un utilisateur peut s’inscrire puis se connecter', async ({ page }) => {
  const email = emailUnique()
  const motDePasse = 'motdepasse123456'

  // --- Inscription ---
  await page.goto('/inscription')

  await page.getByLabel(/^nom$/i).fill('E2E Test')
  await page.getByLabel(/adresse e-mail/i).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(motDePasse)
  await page.getByLabel('Confirmer le mot de passe', { exact: true }).fill(motDePasse)

  await page.getByRole('button', { name: /créer mon compte/i }).click()

  // redirection vers la page de connexion
  await expect(page).toHaveURL(/\/connexion/)

  // --- Connexion ---
  await page.getByLabel(/adresse e-mail/i).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(motDePasse)
  await page.getByRole('button', { name: /déverrouiller/i }).click()

  // redirection vers l'accueil
  await expect(page).toHaveURL('http://localhost:5173/')
})

test('un mauvais mot de passe affiche une erreur à la connexion', async ({ page }) => {
  await page.goto('/connexion')

  await page.getByLabel(/adresse e-mail/i).fill('inconnu@cryptex.test')
  await page.getByLabel('Mot de passe', { exact: true }).fill('nimportequoi123')
  await page.getByRole('button', { name: /déverrouiller/i }).click()

  await expect(page.getByText(/e-mail ou mot de passe incorrect/i)).toBeVisible()
})

test('le toggle langue fonctionne sur l’accueil', async ({ page }) => {
  await page.goto('/')

  await expect(page.getByText(/enfin maîtrisés/i)).toBeVisible()

  await page.getByRole('button', { name: /changer de langue/i }).click()

  await expect(page.getByText(/finally under control/i)).toBeVisible()
})