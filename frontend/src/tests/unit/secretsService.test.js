import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchSecrets, createSecret, canAddSecret } from '../../services/secrets'
import { ApiError } from '../../services/api'

const PROJECT_ID = '3b2efcef-53af-4275-91e5-9eaf90070013'

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', 'jwt-123')
})

describe('services/secrets', () => {
  it('fetchSecrets appelle GET /projects/:id/secrets avec le jeton', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, { role: 'ADMIN', secrets: [] }))

    const data = await fetchSecrets(PROJECT_ID)

    expect(data).toEqual({ role: 'ADMIN', secrets: [] })
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/secrets$`))
    expect(options.headers.Authorization).toBe('Bearer jwt-123')
  })

  it("ajoute les filtres env et q dans l'URL", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, { role: 'ADMIN', secrets: [] }))

    await fetchSecrets(PROJECT_ID, { env: 'PROD', q: '  db pass ' })

    const url = new URL(globalThis.fetch.mock.calls[0][0])
    expect(url.searchParams.get('env')).toBe('PROD')
    expect(url.searchParams.get('q')).toBe('db pass')
  })

  it('ignore une recherche vide', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, { role: 'ADMIN', secrets: [] }))

    await fetchSecrets(PROJECT_ID, { env: 'DEV', q: '   ' })

    const url = new URL(globalThis.fetch.mock.calls[0][0])
    expect(url.searchParams.has('q')).toBe(false)
    expect(url.searchParams.get('env')).toBe('DEV')
  })

  it('createSecret envoie POST avec { nom, valeur, env } uniquement', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(201, { id: 's1', nom: 'API_KEY', env: 'DEV' }))

    const secret = await createSecret(PROJECT_ID, { nom: 'API_KEY', valeur: 'abc', env: 'DEV' })

    expect(secret).toEqual({ id: 's1', nom: 'API_KEY', env: 'DEV' })
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/secrets$`))
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ nom: 'API_KEY', valeur: 'abc', env: 'DEV' })
  })

  it('remonte le statut 409 dans une ApiError', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(409, { error: { message: 'Un secret portant ce nom existe déjà dans cet environnement.' } })
    )

    const error = await createSecret(PROJECT_ID, { nom: 'A', valeur: 'b', env: 'DEV' }).catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(409)
  })
})

describe('canAddSecret', () => {
  it.each([
    ['ADMIN', 'DEV', true],
    ['ADMIN', 'TEST', true],
    ['ADMIN', 'PROD', true],
    ['DEVELOPPEUR', 'DEV', true],
    ['DEVELOPPEUR', 'TEST', true],
    ['DEVELOPPEUR', 'PROD', false],
    ['LECTEUR', 'DEV', false],
    ['LECTEUR', 'TEST', false],
    ['LECTEUR', 'PROD', false],
    [null, 'DEV', false],
  ])('%s en %s → %s', (role, env, expected) => {
    expect(canAddSecret(role, env)).toBe(expected)
  })
})
