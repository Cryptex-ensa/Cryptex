import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  fetchSecrets,
  createSecret,
  revealSecret,
  updateSecret,
  deleteSecret,
  canAddSecret,
  canEditSecret,
  canRevealSecret,
} from '../../services/secrets'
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
  it('fetchSecrets ajoute recents=true seulement quand le filtre est demandé (CRY-33)', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, { role: 'ADMIN', secrets: [] }))
    await fetchSecrets(PROJECT_ID, { env: 'DEV', recents: true })
    await fetchSecrets(PROJECT_ID, { env: 'DEV' })
    const [withFilter, without] = globalThis.fetch.mock.calls.map(([u]) => new URL(u).searchParams)
    expect(withFilter.get('recents')).toBe('true')
    expect(withFilter.get('env')).toBe('DEV')
    expect(without.has('recents')).toBe(false)
  })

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

describe('services/secrets – actions sur un secret', () => {
  const ITEM_ID = '9f1c2d3e-4b5a-4c6d-8e7f-0a1b2c3d4e5f'

  it('revealSecret appelle GET …/secrets/:secretId/reveal', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(200, { id: ITEM_ID, nom: 'API_KEY', env: 'DEV', valeur: 'abc' })
    )

    const data = await revealSecret(PROJECT_ID, ITEM_ID)

    expect(data.valeur).toBe('abc')
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/secrets/${ITEM_ID}/reveal$`))
    expect(options.method).toBeUndefined()
    expect(options.headers.Authorization).toBe('Bearer jwt-123')
  })

  it('updateSecret envoie PUT avec { valeur } uniquement', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(200, { id: ITEM_ID, nom: 'API_KEY', env: 'DEV', modifieLe: '2026-12-17T10:00:00.000Z' })
    )

    const updated = await updateSecret(PROJECT_ID, ITEM_ID, 'nouvelle')

    expect(updated.modifieLe).toBe('2026-12-17T10:00:00.000Z')
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/secrets/${ITEM_ID}$`))
    expect(options.method).toBe('PUT')
    expect(JSON.parse(options.body)).toEqual({ valeur: 'nouvelle' })
  })

  it('deleteSecret envoie DELETE et accepte une réponse 204 sans contenu', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 204,
      json: async () => {
        throw new SyntaxError('Unexpected end of JSON input')
      },
    })

    await expect(deleteSecret(PROJECT_ID, ITEM_ID)).resolves.toEqual({})
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/secrets/${ITEM_ID}$`))
    expect(options.method).toBe('DELETE')
  })
})

describe('canRevealSecret / canEditSecret', () => {
  it.each([
    ['ADMIN', true],
    ['DEVELOPPEUR', true],
    ['LECTEUR', false],
    [null, false],
  ])('révéler en tant que %s → %s', (role, expected) => {
    expect(canRevealSecret(role)).toBe(expected)
  })

  it.each([
    ['ADMIN', 'PROD', true],
    ['DEVELOPPEUR', 'TEST', true],
    ['DEVELOPPEUR', 'PROD', false],
    ['LECTEUR', 'DEV', false],
  ])('modifier/supprimer en tant que %s en %s → %s', (role, env, expected) => {
    expect(canEditSecret(role, env)).toBe(expected)
  })
})
