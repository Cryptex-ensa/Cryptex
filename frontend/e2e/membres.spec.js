import { test, expect } from '@playwright/test'

// Bout en bout (CRY-27) : vrai front (5173) + vrai backend (3000) + vraie base.
// Aucune donnée simulée : comptes, projets et membres sont créés par l'API réelle.
// Grâce à l'ajout de membre, les rôles DÉVELOPPEUR et LECTEUR sont testés en vrai.

const API_URL = 'http://localhost:3000'
const MOT_DE_PASSE = 'MotDePasseE2E123!'

function unique(prefix) {
  return `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1e6)}`
}

async function creerCompte(request, nom) {
  const email = `${unique('e2e.membres')}@cryptex.test`
  const res = await request.post(`${API_URL}/auth/register`, {
    data: { nom, email, motDePasse: MOT_DE_PASSE },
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

async function ajouterMembreApi(request, adminEmail, projetId, email, role) {
  const res = await request.post(`${API_URL}/projects/${projetId}/members`, {
    headers: { Authorization: `Bearer ${await jeton(request, adminEmail)}` },
    data: { email, role },
  })
  expect(res.status()).toBe(201)
}

async function seConnecter(page, email) {
  await page.goto('/connexion')
  await page.getByLabel(/adresse e-mail/i).fill(email)
  await page.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE)
  await page.getByRole('button', { name: /déverrouiller/i }).click()
  await expect(page).toHaveURL(/\/projets$/)
}

/** Ouvre « Ajouter un membre », remplit et valide. */
async function ajouterMembre(page, email, role) {
  await page.getByRole('button', { name: /inviter un membre/i }).click()
  const dialog = page.getByRole('dialog', { name: /inviter un membre/i })
  await dialog.getByLabel(/e-mail/i).fill(email)
  await dialog.getByLabel(/rôle/i).selectOption(role)
  await dialog.getByRole('button', { name: /^ajouter$/i }).click()
  return dialog
}

const listeMembres = (page) => page.getByRole('table', { name: /membres du projet/i })
const lignes = (page) => listeMembres(page).locator('tbody tr')

test.describe('Membres d’un projet (CRY-27)', () => {
  test('un ADMIN ouvre la page Membres depuis le projet et se voit dans la liste', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}`)

    await page.getByRole('main').getByRole('link', { name: /membres/i }).click()

    await expect(page).toHaveURL(new RegExp(`/projets/${projet.id}/membres$`))
    await expect(page.getByRole('heading', { level: 1, name: /membres/i })).toBeVisible()
    await expect(lignes(page)).toHaveCount(1)
    await expect(listeMembres(page)).toContainText(admin)
    await expect(page.getByRole('combobox', { name: 'Rôle de Admin E2E' })).toHaveValue('ADMIN')
  })

  test('ajouter un membre : il apparaît et reste après rechargement', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const invite = await creerCompte(request, 'Invite E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}/membres`)

    const dialog = await ajouterMembre(page, invite, 'LECTEUR')

    await expect(dialog).toBeHidden()
    await expect(page.getByRole('status')).toContainText(/Invite E2E a été ajouté\(e\) comme LECTEUR/)
    await expect(lignes(page)).toHaveCount(2)
    await expect(listeMembres(page)).toContainText(invite)

    await page.reload()
    await expect(lignes(page)).toHaveCount(2)
    await expect(listeMembres(page)).toContainText(invite)
  })

  test('erreurs : compte inconnu (404) puis déjà membre (409)', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}/membres`)

    const dialog = await ajouterMembre(page, `${unique('inconnu')}@cryptex.test`, 'LECTEUR')
    await expect(dialog.getByRole('alert')).toHaveText(/aucun compte avec cet e-mail/i)

    await dialog.getByLabel(/e-mail/i).fill(admin)
    await dialog.getByRole('button', { name: /^ajouter$/i }).click()
    await expect(dialog.getByRole('alert')).toHaveText(/déjà membre/i)
    await expect(lignes(page)).toHaveCount(1)
  })

  test('un DÉVELOPPEUR ajouté voit le projet, ne peut pas ajouter de membre ni de secret en PROD', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const dev = await creerCompte(request, 'Dev E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await ajouterMembreApi(request, admin, projet.id, dev, 'DEVELOPPEUR')

    await seConnecter(page, dev)
    const carte = page.getByRole('main').getByRole('link', { name: new RegExp(projet.nom) })
    await expect(page.getByRole('main')).toContainText('DÉVELOPPEUR')

    await carte.click()
    await page.getByRole('button', { name: /ajouter un secret/i }).click()
    const dialogSecret = page.getByRole('dialog', { name: /ajouter un secret/i })
    await expect(dialogSecret.getByRole('radio', { name: 'PROD' })).toBeDisabled()
    await expect(dialogSecret.getByRole('radio', { name: 'DEV' })).toBeEnabled()
    await dialogSecret.getByRole('button', { name: /annuler/i }).click()

    await page.getByRole('main').getByRole('link', { name: /membres/i }).click()
    await expect(lignes(page)).toHaveCount(2)
    await expect(page.getByRole('button', { name: /inviter un membre/i })).toHaveCount(0)
  })

  test('un LECTEUR ajouté ne voit aucun bouton d’ajout', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const lecteur = await creerCompte(request, 'Lecteur E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await ajouterMembreApi(request, admin, projet.id, lecteur, 'LECTEUR')

    await seConnecter(page, lecteur)
    await page.goto(`/projets/${projet.id}`)
    await expect(page.getByRole('heading', { level: 1, name: projet.nom })).toBeVisible()
    await expect(page.getByRole('button', { name: /ajouter un secret/i })).toHaveCount(0)

    await page.goto(`/projets/${projet.id}/membres`)
    await expect(listeMembres(page)).toContainText(lecteur)
    await expect(page.getByRole('button', { name: /inviter un membre/i })).toHaveCount(0)
  })

  test('un non-membre voit « accès refusé » sur la page Membres', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const autre = await creerCompte(request, 'Autre E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))

    await seConnecter(page, autre)
    await page.goto(`/projets/${projet.id}/membres`)

    await expect(page.getByText(/accès refusé/i)).toBeVisible()
    await expect(page.getByText(admin)).toHaveCount(0)
  })
})

test.describe('Barre latérale – sections du projet', () => {
  test('naviguer entre Secrets et Membres depuis la barre latérale', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await seConnecter(page, admin)

    const nav = page.getByRole('navigation', { name: /navigation principale/i })
    await nav.getByRole('link', { name: projet.nom }).click()
    const sections = nav.getByRole('list', { name: `Sections du projet ${projet.nom}` })
    await expect(sections.getByRole('link', { name: 'Secrets' })).toHaveAttribute('aria-current', 'page')

    await sections.getByRole('link', { name: 'Membres' }).click()
    await expect(page).toHaveURL(new RegExp(`/projets/${projet.id}/membres$`))
    await expect(sections.getByRole('link', { name: 'Membres' })).toHaveAttribute('aria-current', 'page')
    await expect(page.getByRole('heading', { level: 1, name: /membres et rôles/i })).toBeVisible()

    await sections.getByRole('link', { name: 'Secrets' }).click()
    await expect(page).toHaveURL(new RegExp(`/projets/${projet.id}$`))
    await expect(page.getByRole('heading', { level: 1, name: projet.nom })).toBeVisible()
  })
})

test.describe('Changer un rôle (CRY-29)', () => {
  const roleDe = (page, nom) => page.getByRole('combobox', { name: `Rôle de ${nom}` })

  test('un ADMIN change un rôle : conservé après rechargement et visible par le membre', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const membre = await creerCompte(request, 'Membre E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await ajouterMembreApi(request, admin, projet.id, membre, 'LECTEUR')
    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}/membres`)

    await roleDe(page, 'Membre E2E').selectOption('DEVELOPPEUR')
    await expect(page.getByRole('status')).toHaveText('Membre E2E a maintenant le rôle DÉVELOPPEUR.')
    await page.reload()
    await expect(roleDe(page, 'Membre E2E')).toHaveValue('DEVELOPPEUR')

    // Le membre a réellement ses nouveaux droits, mais ne peut pas changer les rôles.
    await page.evaluate(() => localStorage.clear())
    await seConnecter(page, membre)
    await page.goto(`/projets/${projet.id}`)
    await expect(page.getByRole('button', { name: /ajouter un secret/i })).toBeVisible()
    await page.goto(`/projets/${projet.id}/membres`)
    await expect(lignes(page)).toHaveCount(2)
    await expect(page.getByRole('combobox')).toHaveCount(0)
  })

  test('le dernier ADMIN est verrouillé ; avec un second ADMIN, il peut abandonner son rôle', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const second = await creerCompte(request, 'Second E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await ajouterMembreApi(request, admin, projet.id, second, 'LECTEUR')
    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}/membres`)

    await expect(roleDe(page, 'Admin E2E')).toBeDisabled()
    await roleDe(page, 'Second E2E').selectOption('ADMIN')
    await expect(roleDe(page, 'Admin E2E')).toBeEnabled()

    await roleDe(page, 'Admin E2E').selectOption('LECTEUR')
    await page.getByRole('alertdialog').getByRole('button', { name: 'Changer mon rôle' }).click()

    await expect(page.getByRole('combobox')).toHaveCount(0)
    await expect(page.getByRole('button', { name: /inviter un membre/i })).toHaveCount(0)
    await page.reload()
    await expect(lignes(page)).toHaveCount(2)
    await expect(page.getByRole('combobox')).toHaveCount(0)
  })
})

test.describe('Retirer un membre (CRY-30) et quitter un projet (CRY-31)', () => {
  test('un ADMIN retire un membre, qui perd réellement l’accès', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const membre = await creerCompte(request, 'Membre E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await ajouterMembreApi(request, admin, projet.id, membre, 'DEVELOPPEUR')
    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}/membres`)

    await page.getByRole('button', { name: 'Retirer Membre E2E du projet' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Retirer' }).click()
    await expect(page.getByRole('status')).toHaveText('Membre E2E a été retiré(e) du projet.')
    await expect(lignes(page)).toHaveCount(1)
    await page.reload()
    await expect(lignes(page)).toHaveCount(1)

    // L'ancien membre ne voit plus le projet et n'y a plus accès.
    await page.evaluate(() => localStorage.clear())
    await seConnecter(page, membre)
    await expect(page.getByRole('main').getByRole('link', { name: projet.nom })).toHaveCount(0)
    await page.goto(`/projets/${projet.id}/membres`)
    await expect(page.getByText(/accès refusé/i)).toBeVisible()
  })

  test('un membre quitte le projet et revient sur « Vos projets »', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const membre = await creerCompte(request, 'Membre E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await ajouterMembreApi(request, admin, projet.id, membre, 'LECTEUR')
    await seConnecter(page, membre)
    await page.goto(`/projets/${projet.id}/membres`)

    await page.getByRole('button', { name: 'Quitter le projet' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Quitter' }).click()

    await expect(page).toHaveURL(/\/projets$/)
    await expect(page.getByRole('status')).toHaveText(`Vous avez quitté le projet ${projet.nom}.`)
    await expect(page.getByRole('link', { name: projet.nom })).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('link', { name: projet.nom })).toHaveCount(0)
  })

  test('le dernier Admin ne peut pas quitter le projet', async ({ page, request }) => {
    const admin = await creerCompte(request, 'Admin E2E')
    const projet = await creerProjet(request, admin, unique('Projet'))
    await seConnecter(page, admin)
    await page.goto(`/projets/${projet.id}/membres`)

    await page.getByRole('button', { name: 'Quitter le projet' }).click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog.getByRole('alert')).toHaveText(/nommez un autre Admin/i)
    await expect(dialog.getByRole('button', { name: 'Quitter' })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Annuler' }).click()
    await expect(lignes(page)).toHaveCount(1)
  })
})
