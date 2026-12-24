import { test, expect } from '@playwright/test'

// Bout en bout (CRY-28) : vrai front + vrai backend + vraie base.
// Une personne révèle un secret puis est retirée : l'Admin voit l'alerte et change le secret.

const API_URL = 'http://localhost:3000'
const MOT_DE_PASSE = 'MotDePasseE2E123!'

const unique = (prefix) => `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`

async function compte(request, nom) {
  const email = `${unique('e2e.alertes')}@cryptex.test`
  expect((await request.post(`${API_URL}/auth/register`, { data: { nom, email, motDePasse: MOT_DE_PASSE } })).status()).toBe(201)
  const { jeton } = await (await request.post(`${API_URL}/auth/login`, { data: { email, motDePasse: MOT_DE_PASSE } })).json()
  return { email, nom, headers: { Authorization: `Bearer ${jeton}` } }
}

async function preparer(request) {
  const admin = await compte(request, 'Admin Alertes')
  const dev = await compte(request, 'Dev Parti')
  const projet = await (await request.post(`${API_URL}/projects`, { headers: admin.headers, data: { nom: unique('Alertes') } })).json()
  const creer = async (nom, env) =>
    (await request.post(`${API_URL}/projects/${projet.id}/secrets`, { headers: admin.headers, data: { nom, valeur: `ancienne-${nom}`, env } })).json()
  const vu = await creer('API_KEY_VUE', 'DEV')
  await creer('JAMAIS_VU', 'DEV')
  expect((await request.post(`${API_URL}/projects/${projet.id}/members`, { headers: admin.headers, data: { email: dev.email, role: 'DEVELOPPEUR' } })).status()).toBe(201)
  return { admin, dev, projet, vu }
}

async function seConnecter(page, email) {
  await page.goto('/connexion')
  await page.getByLabel(/adresse e-mail/i).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE)
  await page.getByRole('button', { name: /déverrouiller/i }).click()
  await expect(page).toHaveURL(/\/projets$/)
}

test.describe('Alerte après un départ (CRY-28)', () => {
  test("retrait après révélation : l'Admin voit l'alerte, change le secret, l'alerte disparaît", async ({ page, request }) => {
    const { admin, dev, projet, vu } = await preparer(request)
    expect((await request.get(`${API_URL}/projects/${projet.id}/secrets/${vu.id}/reveal`, { headers: dev.headers })).ok()).toBeTruthy()
    const membres = await (await request.get(`${API_URL}/projects/${projet.id}/members`, { headers: admin.headers })).json()
    const devId = membres.members.find((m) => m.email === dev.email).id
    expect((await request.delete(`${API_URL}/projects/${projet.id}/members/${devId}`, { headers: admin.headers })).status()).toBe(204)

    await seConnecter(page, admin.email)
    await page.goto(`/projets/${projet.id}`)
    const alerte = page.getByRole('alert')
    await expect(alerte).toContainText('1 secret à changer après le départ de Dev Parti')
    await expect(alerte).toContainText(dev.email)
    await expect(alerte).toContainText('API_KEY_VUE')
    await expect(alerte).not.toContainText('JAMAIS_VU')
    await expect(alerte).not.toContainText('ancienne-')

    await page.getByRole('button', { name: 'Modifier API_KEY_VUE' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel(/nouvelle valeur/i).fill('nouvelle-valeur-e2e')
    await dialog.getByRole('button', { name: /enregistrer/i }).click()
    await expect(page.getByRole('alert')).toHaveCount(0)

    await page.reload()
    await expect(page.getByRole('list', { name: 'Secrets DEV' })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test("départ volontaire après révélation : alerte ; un DÉVELOPPEUR ne voit jamais d'alerte", async ({ page, request }) => {
    const { admin, dev, projet, vu } = await preparer(request)
    const autre = await compte(request, 'Dev Restant')
    await request.post(`${API_URL}/projects/${projet.id}/members`, { headers: admin.headers, data: { email: autre.email, role: 'DEVELOPPEUR' } })
    await request.get(`${API_URL}/projects/${projet.id}/secrets/${vu.id}/reveal`, { headers: dev.headers })
    expect((await request.post(`${API_URL}/projects/${projet.id}/leave`, { headers: dev.headers })).status()).toBe(204)

    await seConnecter(page, autre.email)
    await page.goto(`/projets/${projet.id}`)
    await expect(page.getByRole('list', { name: 'Secrets DEV' })).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)

    await page.getByRole('button', { name: /se déconnecter/i }).click()
    await seConnecter(page, admin.email)
    await page.goto(`/projets/${projet.id}`)
    await expect(page.getByRole('alert')).toContainText('après le départ de Dev Parti')
  })
})
