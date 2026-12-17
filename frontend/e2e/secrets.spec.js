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

/** Remplit et valide la fenêtre « Ajouter un secret » déjà ouverte. */
async function ajouterSecretDansDialog(page, { nom, valeur, env = 'DEV' }) {
  const dialog = page.getByRole('dialog', { name: /ajouter un secret/i })
  await dialog.locator('label', { hasText: new RegExp(`^${env}$`) }).click()
  await dialog.getByLabel(/nom du secret/i).fill(nom)
  await dialog.getByLabel('Valeur', { exact: true }).fill(valeur)
  await dialog.getByRole('button', { name: /^ajouter$/i }).click()
  return dialog
}

async function ajouterSecret(page, secret) {
  await page.getByRole('button', { name: /ajouter un secret/i }).click()
  return ajouterSecretDansDialog(page, secret)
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

  test('RG-18 : le même nom est accepté dans deux environnements différents', async ({ page, request }) => {
    const email = await creerCompte(request)
    const projet = await creerProjet(request, email, unique('Projet'))
    await seConnecter(page, email)
    await page.goto(`/projets/${projet.id}`)

    const dialogDev = await ajouterSecret(page, { nom: 'API_KEY', valeur: 'valeur-dev', env: 'DEV' })
    await expect(dialogDev).toBeHidden()
    await expect(page.getByRole('list', { name: /secrets dev/i }).getByText('API_KEY')).toBeVisible()

    const dialogProd = await ajouterSecret(page, { nom: 'API_KEY', valeur: 'valeur-prod', env: 'PROD' })
    await expect(dialogProd).toBeHidden()
    await expect(page.getByText(/existe déjà/i)).toHaveCount(0)
    await expect(page.getByRole('status')).toContainText(/API_KEY.*PROD/)

    // chaque secret n'apparaît qu'une fois, dans son propre environnement
    const listeProd = page.getByRole('list', { name: /secrets prod/i })
    await expect(listeProd.getByRole('listitem')).toHaveCount(1)
    await page.getByRole('tab', { name: 'DEV' }).click()
    const listeDev = page.getByRole('list', { name: /secrets dev/i })
    await expect(listeDev.getByRole('listitem')).toHaveCount(1)

    // ce sont bien deux secrets distincts, avec chacun sa valeur
    await listeDev.getByRole('button', { name: /révéler api_key/i }).click()
    await expect(listeDev.getByLabel(/valeur de api_key/i)).toHaveText('valeur-dev')
    await page.getByRole('tab', { name: 'PROD' }).click()
    await listeProd.getByRole('button', { name: /révéler api_key/i }).click()
    await expect(listeProd.getByLabel(/valeur de api_key/i)).toHaveText('valeur-prod')

    // et ils sont bien enregistrés tous les deux
    const res = await request.get(`${API_URL}/projects/${projet.id}/secrets`, {
      headers: { Authorization: `Bearer ${await jeton(request, email)}` },
    })
    const { secrets } = await res.json()
    expect(secrets.filter((s) => s.nom === 'API_KEY')).toHaveLength(2)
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

async function creerSecretApi(request, email, projetId, { nom, valeur, env }) {
  const res = await request.post(`${API_URL}/projects/${projetId}/secrets`, {
    headers: { Authorization: `Bearer ${await jeton(request, email)}` },
    data: { nom, valeur, env },
  })
  expect(res.status()).toBe(201)
  return res.json()
}

async function preparer(page, request, secrets) {
  const email = await creerCompte(request)
  const projet = await creerProjet(request, email, unique('Projet'))
  for (const s of secrets) await creerSecretApi(request, email, projet.id, s)
  await seConnecter(page, email)
  await page.goto(`/projets/${projet.id}`)
  return { email, projet }
}

test.describe('Révéler, modifier, supprimer un secret', () => {
  test('révéler affiche la vraie valeur déchiffrée, puis la masque', async ({ page, request }) => {
    const valeur = unique('postgres://user:pass@db')
    await preparer(page, request, [{ nom: 'DATABASE_URL', valeur, env: 'DEV' }])
    const liste = page.getByRole('list', { name: /secrets dev/i })

    await expect(page.getByText(valeur)).toHaveCount(0)
    await liste.getByRole('button', { name: /révéler database_url/i }).click()
    await expect(liste.getByLabel(/valeur de database_url/i)).toHaveText(valeur)

    await liste.getByRole('button', { name: /masquer database_url/i }).click()
    await expect(page.getByText(valeur)).toHaveCount(0)
  })

  test('confidentialité : la valeur n’est jamais présente dans la page, sauf pendant la révélation', async ({ page, request }) => {
    const valeur = unique('valeur-confidentielle')
    const email = await creerCompte(request)
    const projet = await creerProjet(request, email, unique('Projet'))
    await seConnecter(page, email)
    await page.goto(`/projets/${projet.id}`)
    const htmlContient = async () => (await page.content()).includes(valeur)

    // saisie : champ masqué
    await page.getByRole('button', { name: /ajouter un secret/i }).click()
    const champ = page.getByRole('dialog').getByLabel('Valeur', { exact: true })
    await expect(champ).toHaveAttribute('type', 'password')
    await ajouterSecretDansDialog(page, { nom: 'TOKEN', valeur })

    // après l'ajout : absente du HTML (ni texte, ni attribut, ni champ caché)
    await expect(page.getByRole('list', { name: /secrets dev/i }).getByText('TOKEN')).toBeVisible()
    expect(await htmlContient()).toBe(false)

    // la liste renvoyée par l'API ne contient pas non plus la valeur
    const reponseListe = page.waitForResponse((r) => r.url().includes(`/projects/${projet.id}/secrets?`))
    await page.reload()
    expect(JSON.stringify(await (await reponseListe).json())).not.toContain(valeur)
    expect(await htmlContient()).toBe(false)

    // révélée : présente, puis masquée : retirée du HTML
    const liste = page.getByRole('list', { name: /secrets dev/i })
    await liste.getByRole('button', { name: /révéler token/i }).click()
    await expect(liste.getByLabel(/valeur de token/i)).toHaveText(valeur)
    await liste.getByRole('button', { name: /masquer token/i }).click()
    await expect(liste.getByLabel(/valeur de token/i)).toHaveCount(0)
    expect(await htmlContient()).toBe(false)
  })

  test('copier met la valeur dans le presse-papiers', async ({ page, request, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'permissions presse-papiers propres à Chromium')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const valeur = unique('sk_test')
    await preparer(page, request, [{ nom: 'STRIPE_KEY', valeur, env: 'DEV' }])
    const liste = page.getByRole('list', { name: /secrets dev/i })

    await liste.getByRole('button', { name: /révéler stripe_key/i }).click()
    await liste.getByRole('button', { name: /copier/i }).click()

    await expect(liste.getByRole('button', { name: /copié/i })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(valeur)
  })

  test('modifier remplace la valeur, affiche le badge et persiste après rechargement', async ({ page, request }) => {
    await preparer(page, request, [{ nom: 'API_KEY', valeur: 'ancienne-valeur', env: 'TEST' }])
    await page.goto(`${page.url()}?env=TEST`)
    const liste = page.getByRole('list', { name: /secrets test/i })
    await expect(liste.getByText(/modifié récemment/i)).toHaveCount(0)

    await liste.getByRole('button', { name: /modifier api_key/i }).click()
    const dialog = page.getByRole('dialog', { name: /modifier un secret/i })
    await expect(dialog.getByText('TEST', { exact: true })).toBeVisible()
    await dialog.getByLabel('Nouvelle valeur', { exact: true }).fill('nouvelle-valeur')
    await dialog.getByRole('button', { name: /^enregistrer$/i }).click()

    await expect(dialog).toBeHidden()
    await expect(page.getByRole('status')).toContainText('API_KEY')
    await expect(liste.getByText(/modifié récemment/i)).toBeVisible()

    await page.reload()
    await expect(liste.getByText(/modifié récemment/i)).toBeVisible()
    await liste.getByRole('button', { name: /révéler api_key/i }).click()
    await expect(liste.getByLabel(/valeur de api_key/i)).toHaveText('nouvelle-valeur')
  })

  test('supprimer demande confirmation ; annuler ne supprime rien', async ({ page, request }) => {
    await preparer(page, request, [
      { nom: 'A_GARDER', valeur: 'x', env: 'DEV' },
      { nom: 'A_SUPPRIMER', valeur: 'y', env: 'DEV' },
    ])
    const liste = page.getByRole('list', { name: /secrets dev/i })

    await liste.getByRole('button', { name: /supprimer a_supprimer/i }).click()
    const confirmation = page.getByRole('alertdialog')
    await expect(confirmation).toContainText('A_SUPPRIMER')
    await confirmation.getByRole('button', { name: /annuler/i }).click()
    await expect(liste.getByText('A_SUPPRIMER')).toBeVisible()

    await liste.getByRole('button', { name: /supprimer a_supprimer/i }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: /^supprimer$/i }).click()

    await expect(page.getByRole('alertdialog')).toBeHidden()
    await expect(page.getByRole('status')).toContainText('A_SUPPRIMER')
    await expect(liste.getByText('A_SUPPRIMER')).toHaveCount(0)
    await expect(liste.getByText('A_GARDER')).toBeVisible()

    await page.reload()
    await expect(page.getByRole('list', { name: /secrets dev/i }).getByText('A_SUPPRIMER')).toHaveCount(0)
  })
})
