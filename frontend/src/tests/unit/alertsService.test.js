import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchAlerts } from '../../services/alerts'
import { ApiError } from '../../services/api'

const PROJECT_ID = '3b2efcef-53af-4275-91e5-9eaf90070013'
const jsonResponse = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  localStorage.setItem('cryptex-token', 'jwt-123')
})

describe('services/alerts', () => {
  it('fetchAlerts appelle GET /projects/:id/alertes avec le jeton', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, { alertes: [] }))
    expect(await fetchAlerts(PROJECT_ID)).toEqual({ alertes: [] })
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(new URL(url).pathname).toBe(`/projects/${PROJECT_ID}/alertes`)
    expect(options.method ?? 'GET').toBe('GET')
    expect(options.headers.Authorization).toBe('Bearer jwt-123')
  })

  it('un refus (403) remonte en ApiError', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(403, { error: { message: 'Accès refusé.' } }))
    const error = await fetchAlerts(PROJECT_ID).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(403)
  })
})
