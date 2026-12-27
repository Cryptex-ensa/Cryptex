import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import i18n from '../../i18n'
import App from '../../App'

// Application complète ; seul le réseau est simulé, avec les réponses des routes /auth/2fa/*.
vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async () => 'data:image/png;base64,QR') } }))

const KEY = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP'
const GOOD = '123456'

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

function fakeServer({ active = false, twoFactorAtLogin = false } = {}) {
  let isActive = active
  return vi.fn(async (input, options = {}) => {
    const { pathname } = new URL(input)
    const method = options.method ?? 'GET'
    const body = options.body ? JSON.parse(options.body) : {}
    if (pathname === '/projects') return jsonResponse(200, [])
    if (pathname === '/auth/2fa/status') return jsonResponse(200, { active: isActive })
    if (pathname === '/auth/2fa/setup') return jsonResponse(200, { cle: KEY, otpauthUrl: `otpauth://totp/Cryptex:x?secret=${KEY}` })
    if (pathname === '/auth/2fa/enable' || pathname === '/auth/2fa/disable') {
      if (body.code !== GOOD) return jsonResponse(400, { error: { message: 'Code incorrect ou expiré.' } })
      isActive = pathname.endsWith('enable')
      return jsonResponse(200, { active: isActive })
    }
    if (pathname === '/auth/login' && method === 'POST') {
      return jsonResponse(200, twoFactorAtLogin ? { deuxFacteurs: true, jetonTemporaire: 'tmp-jwt' } : { jeton: 'jwt' })
    }
    if (pathname === '/auth/2fa/verify') {
      if (body.jetonTemporaire !== 'tmp-jwt') return jsonResponse(401, { error: { message: 'Session de connexion expirée, reconnectez-vous.' } })
      if (body.code === '999999') return jsonResponse(429, { error: { message: 'Trop de codes incorrects.' } })
      if (body.code !== GOOD) return jsonResponse(401, { error: { message: 'Code incorrect ou expiré.' } })
      return jsonResponse(200, { jeton: 'vrai-jwt' })
    }
    return jsonResponse(404, { error: { message: 'Route introuvable.' } })
  })
}

function renderAt(path) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>
  )
}

const posts = (path) => globalThis.fetch.mock.calls.filter(([u, o]) => o?.method === 'POST' && u.endsWith(path))

beforeEach(async () => {
  vi.clearAllMocks()
  localStorage.clear()
  await i18n.changeLanguage('fr')
})

describe('Page Sécurité – activer / désactiver (CRY-37)', () => {
  beforeEach(() => localStorage.setItem('cryptex-token', 'jwt'))

  it("s'ouvre depuis la barre latérale et indique l'état désactivé", async () => {
    globalThis.fetch = fakeServer()
    renderAt('/projets')
    await userEvent.click(screen.getByRole('link', { name: 'Sécurité' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Sécurité du compte' })).toBeInTheDocument()
    expect(await screen.findByText('DÉSACTIVÉE')).toBeInTheDocument()
  })

  it('active la double authentification : QR code, clé lisible, code, confirmation', async () => {
    globalThis.fetch = fakeServer()
    renderAt('/securite')

    await userEvent.click(await screen.findByRole('button', { name: 'Activer' }))
    expect(await screen.findByRole('img', { name: /qr code/i })).toHaveAttribute('src', 'data:image/png;base64,QR')
    expect(screen.getByLabelText('Clé de configuration')).toHaveTextContent('JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP')

    await userEvent.type(screen.getByLabelText('Code à 6 chiffres'), '000000')
    await userEvent.click(screen.getByRole('button', { name: 'Activer la double authentification' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/code incorrect/i)

    await userEvent.clear(screen.getByLabelText('Code à 6 chiffres'))
    await userEvent.type(screen.getByLabelText('Code à 6 chiffres'), GOOD)
    await userEvent.click(screen.getByRole('button', { name: 'Activer la double authentification' }))

    expect(await screen.findByRole('status')).toHaveTextContent(/activée/i)
    expect(screen.getByText('ACTIVÉE')).toBeInTheDocument()
    expect(screen.queryByLabelText('Clé de configuration')).not.toBeInTheDocument()
    expect(JSON.parse(posts('/auth/2fa/enable').at(-1)[1].body)).toEqual({ code: GOOD })
  })

  it('refuse un code incomplet sans appeler le serveur', async () => {
    globalThis.fetch = fakeServer()
    renderAt('/securite')
    await userEvent.click(await screen.findByRole('button', { name: 'Activer' }))
    await screen.findByLabelText('Clé de configuration')
    await userEvent.type(screen.getByLabelText('Code à 6 chiffres'), '123')
    await userEvent.click(screen.getByRole('button', { name: 'Activer la double authentification' }))
    expect(screen.getByRole('alert')).toHaveTextContent('6 chiffres')
    expect(posts('/auth/2fa/enable')).toHaveLength(0)
  })

  it('désactive avec le code actuel ; Annuler ne change rien', async () => {
    globalThis.fetch = fakeServer({ active: true })
    renderAt('/securite')

    await userEvent.click(await screen.findByRole('button', { name: 'Désactiver' }))
    await userEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(posts('/auth/2fa/disable')).toHaveLength(0)

    await userEvent.click(screen.getByRole('button', { name: 'Désactiver' }))
    await userEvent.type(screen.getByLabelText('Code à 6 chiffres'), GOOD)
    const form = screen.getByLabelText('Code à 6 chiffres').closest('form')
    await userEvent.click(within(form).getByRole('button', { name: 'Désactiver' }))

    expect(await screen.findByRole('status')).toHaveTextContent(/désactivée/i)
    expect(screen.getByText('DÉSACTIVÉE')).toBeInTheDocument()
  })
})

describe('Connexion en deux étapes (CRY-37)', () => {
  async function passwordStep() {
    await userEvent.type(screen.getByLabelText(/adresse e-mail/i), 'hiba@test.loc')
    await userEvent.type(screen.getByLabelText('Mot de passe', { exact: true }), 'MotDePasse123!')
    await userEvent.click(screen.getByRole('button', { name: /déverrouiller/i }))
    return screen.findByRole('heading', { name: 'Vérification en deux étapes' })
  }

  it('sans double authentification, la connexion reste en une étape', async () => {
    globalThis.fetch = fakeServer()
    renderAt('/connexion')
    await userEvent.type(screen.getByLabelText(/adresse e-mail/i), 'hiba@test.loc')
    await userEvent.type(screen.getByLabelText('Mot de passe', { exact: true }), 'MotDePasse123!')
    await userEvent.click(screen.getByRole('button', { name: /déverrouiller/i }))
    expect(await screen.findByRole('heading', { level: 1, name: /vos projets/i })).toBeInTheDocument()
    expect(localStorage.getItem('cryptex-token')).toBe('jwt')
  })

  it('demande le code après le mot de passe, sans stocker de jeton avant', async () => {
    globalThis.fetch = fakeServer({ twoFactorAtLogin: true })
    renderAt('/connexion')
    await passwordStep()
    expect(localStorage.getItem('cryptex-token')).toBeNull()
    expect(screen.getByLabelText('Code de vérification')).toHaveFocus()

    await userEvent.type(screen.getByLabelText('Code de vérification'), GOOD)
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier' }))

    expect(await screen.findByRole('heading', { level: 1, name: /vos projets/i })).toBeInTheDocument()
    expect(localStorage.getItem('cryptex-token')).toBe('vrai-jwt')
    expect(JSON.parse(posts('/auth/2fa/verify')[0][1].body)).toEqual({ jetonTemporaire: 'tmp-jwt', code: GOOD })
  })

  it.each([
    ['000000', /code incorrect/i],
    ['999999', /trop de codes/i],
  ])('code %s : message clair, on reste sur l’étape du code', async (code, message) => {
    globalThis.fetch = fakeServer({ twoFactorAtLogin: true })
    renderAt('/connexion')
    await passwordStep()
    await userEvent.type(screen.getByLabelText('Code de vérification'), code)
    await userEvent.click(screen.getByRole('button', { name: 'Vérifier' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getByLabelText('Code de vérification')).toHaveValue('')
    expect(localStorage.getItem('cryptex-token')).toBeNull()
  })

  it('« Revenir au mot de passe » ramène au formulaire, mot de passe effacé', async () => {
    globalThis.fetch = fakeServer({ twoFactorAtLogin: true })
    renderAt('/connexion')
    await passwordStep()
    await userEvent.click(screen.getByRole('button', { name: 'Revenir au mot de passe' }))
    expect(screen.getByRole('heading', { name: /content de vous revoir/i })).toBeInTheDocument()
    expect(screen.getByLabelText('Mot de passe', { exact: true })).toHaveValue('')
  })
})
