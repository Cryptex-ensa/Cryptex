import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchProjects, createProject, ApiError } from '../../services/projects'

function jsonResponse(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body }
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
})

describe('services/projects', () => {
  it('fetchProjects envoie GET /projects avec le jeton Bearer', async () => {
    localStorage.setItem('cryptex-token', 'jwt-123')
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, [{ id: '1', nom: 'A', role: 'ADMIN' }]))

    const data = await fetchProjects()

    expect(data).toEqual([{ id: '1', nom: 'A', role: 'ADMIN' }])
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(/\/projects$/)
    expect(options.method).toBeUndefined()
    expect(options.headers.Authorization).toBe('Bearer jwt-123')
  })

  it("n'envoie pas d'en-tête Authorization sans jeton", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, []))

    await fetchProjects()

    expect(globalThis.fetch.mock.calls[0][1].headers).not.toHaveProperty('Authorization')
  })

  it('createProject envoie POST /projects avec { nom } en JSON', async () => {
    localStorage.setItem('cryptex-token', 'jwt-123')
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(201, { id: '2', nom: 'B', role: 'ADMIN' }))

    const project = await createProject('B')

    expect(project).toEqual({ id: '2', nom: 'B', role: 'ADMIN' })
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(/\/projects$/)
    expect(options.method).toBe('POST')
    expect(options.body).toBe(JSON.stringify({ nom: 'B' }))
    expect(options.headers['Content-Type']).toBe('application/json')
  })

  it("lève une ApiError avec le statut et le message de l'API", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(jsonResponse(401, { error: { message: 'Jeton manquant, invalide ou expiré.' } }))

    const error = await createProject('X').catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(401)
    expect(error.message).toBe('Jeton manquant, invalide ou expiré.')
  })

  it("lève une ApiError même si la réponse d'erreur n'est pas du JSON", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new SyntaxError('bad json')
      },
    })

    const error = await fetchProjects().catch((e) => e)

    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(500)
    expect(error.message).toBe('')
  })
})
