import { test, expect } from '@playwright/test'

// Bout en bout (CRY-33) : vrai front + vrai backend + vraie base.
// Un secret n'est « récent » que s'il a été modifié (PUT) ces 7 derniers jours.

const API_URL = 'http://localhost:3000'
const MOT_DE_PASSE = 'MotDePasseE2E123!'

function unique(prefix) {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`
}

async function preparer(request) {
  const email = `${unique('e2e.recents')}@cryptex.test`
  expect((await request.post(`${API_URL}/auth/register`, { data: { nom: 'Admin Recents', email, motDePasse: MOT_DE_PASSE } })).status()).toBe(201)
  const { jeton } = await (await request.post(`${API_URL}/auth/login`, { data: { email, motDePasse: MOT_DE_PASSE } })).json()
  const headers = { Authorization: `Bearer ${jeton}` }
  const projet = await (await request.post(`${API_URL}/projects`, { headers, data: { nom: unique('Recents') } })).json()
  const creer = async (nom) =>
    (await request.post(`${API_URL}/projects/${projet.id}/secrets`, { headers, data: { nom, valeur: 'v1', env: 'DEV' } })).json()
  const modifie = await creer('API_KEY_MODIFIEE')
  await creer('DB_PASSWORD_INTACT')
  const res = await request.put(`${API_URL}/projects/${projet.id}/secrets/${modifie.id}`, { headers, data: { valeur: 'v2' } })
  expect(res.ok()).toBeTruthy()
  return { email, projet }
}

async function seConnecter(page, email) {
  await page.goto('/connexion')
  await page.getByLabel(/adresse e-mail/i).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE)
  await page.getByRole('button', { name: /déverrouiller/i }).click()
  await expect(page).toHaveURL(/\/projets$/)
}

const liste = (page, env = 'DEV') => page.getByRole('list', { name: `Secrets ${env}` })

test.describe('Secrets modifiés récemment (CRY-33)', () => {
  test('le filtre ne garde que le secret modifié, et reste après rechargement', async ({ page, request }) => {
    const { email, projet } = await preparer(request)
    await seConnecter(page, email)
    await page.goto(`/projets/${projet.id}`)

    await expect(liste(page).getByRole('listitem')).toHaveCount(2)
    const filtre = page.getByRole('button', { name: /modifiés récemment/i })
    await filtre.click()
    await expect(filtre).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/recents=true/)
    await expect(liste(page).getByRole('listitem')).toHaveCount(1)
    await expect(liste(page)).toContainText('API_KEY_MODIFIEE')
    await expect(liste(page)).not.toContainText('DB_PASSWORD_INTACT')

    await page.reload()
    await expect(liste(page).getByRole('listitem')).toHaveCount(1)
    await expect(page.getByRole('button', { name: /modifiés récemment/i })).toHaveAttribute('aria-pressed', 'true')
  })

  test("un onglet sans modification récente affiche un message, puis « Afficher tous »", async ({ page, request }) => {
    const { email, projet } = await preparer(request)
    await seConnecter(page, email)
    await page.goto(`/projets/${projet.id}?env=TEST&recents=true`)

    await expect(page.getByText('Aucun secret modifié ces 7 derniers jours en TEST.')).toBeVisible()
    await page.getByRole('button', { name: /afficher tous les secrets/i }).click()
    await expect(page).not.toHaveURL(/recents=true/)
    await expect(page.getByRole('button', { name: /modifiés récemment/i })).toHaveAttribute('aria-pressed', 'false')
  })
})
