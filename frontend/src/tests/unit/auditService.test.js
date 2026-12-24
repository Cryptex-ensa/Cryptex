import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchAudit, AUDIT_PAGE_SIZE } from '../../services/audit'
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

describe('services/audit', () => {
  it('fetchAudit appelle GET /projects/:id/audit page 1, 50 lignes, avec le jeton', async () => {
    const body = { actions: [], total: 0 }
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, body))

    expect(await fetchAudit(PROJECT_ID)).toEqual(body)
    const [url, options] = globalThis.fetch.mock.calls[0]
    const parsed = new URL(url)
    expect(parsed.pathname).toBe(`/projects/${PROJECT_ID}/audit`)
    expect(parsed.searchParams.get('page')).toBe('1')
    expect(parsed.searchParams.get('limite')).toBe(String(AUDIT_PAGE_SIZE))
    expect(AUDIT_PAGE_SIZE).toBe(50) // maximum accepté par le backend
    expect(options.method ?? 'GET').toBe('GET')
    expect(options.headers.Authorization).toBe('Bearer jwt-123')
  })

  it('fetchAudit transmet la page demandée', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, { actions: [], total: 0 }))
    await fetchAudit(PROJECT_ID, { page: 3 })
    expect(new URL(globalThis.fetch.mock.calls[0][0]).searchParams.get('page')).toBe('3')
  })

  it('un refus du backend (403) remonte en ApiError avec son statut', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      jsonResponse(403, { error: { message: 'Accès refusé : seul un Admin peut consulter le journal.' } })
    )
    const error = await fetchAudit(PROJECT_ID).catch((e) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(403)
  })
})
