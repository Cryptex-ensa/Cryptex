import { test, expect } from '@playwright/test'
import { Buffer } from 'node:buffer'
import { createHmac } from 'node:crypto'

// Bout en bout (CRY-37) : vrai front + vrai backend + vraie base.
// Le test joue le rôle de l'application d'authentification : il calcule les codes TOTP (RFC 6238).

const API_URL = 'http://localhost:3000'
const MOT_DE_PASSE = 'MotDePasseE2E123!'
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32Decode(text) {
  let bits = 0
  let value = 0
  const bytes = []
  for (const char of text.replace(/\s+/g, '')) {
    value = ((value << 5) | ALPHABET.indexOf(char)) & 0xffff
    bits += 5
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

function totpAt(key, step) {
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(step))
  const hmac = createHmac('sha1', base32Decode(key)).update(counter).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  return String((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

/**
 * Comme un vrai utilisateur : chaque code est lu au moment de le saisir, et un code déjà utilisé
 * n'est jamais réutilisé (le serveur le refuserait). Si besoin, on attend le code suivant.
 */
function authenticator(key) {
  let lastStep = -Infinity
  return async function nextCode() {
    for (;;) {
      const current = Math.floor(Date.now() / 30000)
      const step = Math.max(current, lastStep + 1)
      // le serveur accepte jusqu'à un pas d'avance ; on garde 3 s de marge avant le pas suivant
      if (step === current || (step === current + 1 && 30_000 - (Date.now() % 30_000) < 27_000)) {
        lastStep = step
        return totpAt(key, step)
      }
      await new Promise((resolve) => setTimeout(resolve, 500))
    }
  }
}

async function creerCompte(request) {
  const email = `e2e.2fa.${Date.now()}.${Math.floor(Math.random() * 1e6)}@cryptex.test`
  const res = await request.post(`${API_URL}/auth/register`, { data: { nom: 'E2E 2FA', email, motDePasse: MOT_DE_PASSE } })
  expect(res.status()).toBe(201)
  return email
}

async function motDePasse(page, email) {
  await page.goto('/connexion')
  await page.getByLabel(/adresse e-mail/i).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE)
  await page.getByRole('button', { name: /déverrouiller/i }).click()
}

test.describe('Double authentification (CRY-37)', () => {
  test.setTimeout(120_000)

  test('activer, se connecter en deux étapes, puis désactiver', async ({ page, request }) => {
    const email = await creerCompte(request)
    await motDePasse(page, email)
    await expect(page).toHaveURL(/\/projets$/)

    // Activation depuis la page Sécurité
    await page.getByRole('link', { name: 'Sécurité' }).click()
    await expect(page.getByText('DÉSACTIVÉE', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Activer' }).click()
    await expect(page.getByRole('img', { name: /qr code/i })).toBeVisible()
    const cle = (await page.getByLabel('Clé de configuration').textContent()).replace(/\s+/g, '')
    expect(cle).toMatch(/^[A-Z2-7]{32}$/)
    const nextCode = authenticator(cle)

    await page.getByLabel('Code à 6 chiffres').fill(await nextCode())
    await page.getByRole('button', { name: 'Activer la double authentification' }).click()
    await expect(page.getByRole('status')).toContainText('activée')
    await expect(page.getByText('ACTIVÉE', { exact: true })).toBeVisible()

    // Déconnexion puis reconnexion : le code est exigé
    await page.getByRole('button', { name: /se déconnecter/i }).click()
    await motDePasse(page, email)
    await expect(page.getByRole('heading', { name: 'Vérification en deux étapes' })).toBeVisible()
    expect(await page.evaluate(() => localStorage.getItem('cryptex-token'))).toBeNull()

    await page.getByLabel('Code de vérification').fill('000000')
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await expect(page.getByRole('alert')).toContainText(/code incorrect/i)

    await page.getByLabel('Code de vérification').fill(await nextCode())
    await page.getByRole('button', { name: 'Vérifier' }).click()
    await expect(page).toHaveURL(/\/projets$/)

    // Désactivation avec le code suivant
    await page.goto('/securite')
    await page.getByRole('button', { name: 'Désactiver' }).click()
    await page.getByLabel('Code à 6 chiffres').fill(await nextCode())
    await page.locator('form').getByRole('button', { name: 'Désactiver' }).click()
    await expect(page.getByRole('status')).toContainText('désactivée')

    // Reconnexion : de nouveau une seule étape
    await page.getByRole('button', { name: /se déconnecter/i }).click()
    await motDePasse(page, email)
    await expect(page).toHaveURL(/\/projets$/)
  })

  test('le jeton temporaire ne donne accès à rien sans le code', async ({ request }) => {
    const email = await creerCompte(request)
    const { jeton } = await (await request.post(`${API_URL}/auth/login`, { data: { email, motDePasse: MOT_DE_PASSE } })).json()
    const headers = { Authorization: `Bearer ${jeton}` }
    const { cle } = await (await request.post(`${API_URL}/auth/2fa/setup`, { headers })).json()
    const nextCode = authenticator(cle)
    expect((await request.post(`${API_URL}/auth/2fa/enable`, { headers, data: { code: await nextCode() } })).status()).toBe(200)

    const login = await (await request.post(`${API_URL}/auth/login`, { data: { email, motDePasse: MOT_DE_PASSE } })).json()
    expect(login.jeton).toBeUndefined()
    const res = await request.get(`${API_URL}/projects`, { headers: { Authorization: `Bearer ${login.jetonTemporaire}` } })
    expect(res.status()).toBe(401)
  })
})
