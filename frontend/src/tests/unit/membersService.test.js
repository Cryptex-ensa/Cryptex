import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fetchMembers, addMember, removeMember, leaveProject, canManageMembers, ROLES } from '../../services/members'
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

describe('services/members', () => {
  it('fetchMembers appelle GET /projects/:id/members avec le jeton', async () => {
    const body = { role: 'ADMIN', members: [{ id: 'u1', nom: 'Hiba', email: 'h@test.loc', role: 'ADMIN' }] }
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(200, body))

    expect(await fetchMembers(PROJECT_ID)).toEqual(body)
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/members$`))
    expect(options.method ?? 'GET').toBe('GET')
    expect(options.headers.Authorization).toBe('Bearer jwt-123')
  })

  it('addMember envoie POST avec seulement email et role', async () => {
    const created = { id: 'u2', nom: 'Salma', email: 's@test.loc', role: 'LECTEUR' }
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(201, created))

    expect(await addMember(PROJECT_ID, { email: 's@test.loc', role: 'LECTEUR' })).toEqual(created)
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/members$`))
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ email: 's@test.loc', role: 'LECTEUR' })
  })

  it.each([
    [404, 'Aucun compte avec cet e-mail.'],
    [409, 'Cet utilisateur est déjà membre du projet.'],
    [403, 'Accès refusé : seul un Admin peut ajouter un membre.'],
  ])('transmet le statut %i et le message du backend', async (status, message) => {
    globalThis.fetch = vi.fn().mockResolvedValue(jsonResponse(status, { error: { message } }))

    const err = await addMember(PROJECT_ID, { email: 'x@test.loc', role: 'LECTEUR' }).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(status)
    expect(err.message).toBe(message)
  })

  it('seul un ADMIN peut gérer les membres', () => {
    expect(ROLES).toEqual(['ADMIN', 'DEVELOPPEUR', 'LECTEUR'])
    expect(canManageMembers('ADMIN')).toBe(true)
    expect(canManageMembers('DEVELOPPEUR')).toBe(false)
    expect(canManageMembers('LECTEUR')).toBe(false)
    expect(canManageMembers(null)).toBe(false)
  })
})

describe('services/members – retirer et quitter', () => {
  it('removeMember envoie DELETE /projects/:id/members/:userId', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 204, json: async () => { throw new Error('vide') } })
    await removeMember(PROJECT_ID, 'u2')
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/members/u2$`))
    expect(options.method).toBe('DELETE')
  })

  it('leaveProject envoie POST /projects/:id/leave', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: true, status: 204, json: async () => { throw new Error('vide') } })
    await leaveProject(PROJECT_ID)
    const [url, options] = globalThis.fetch.mock.calls[0]
    expect(url).toMatch(new RegExp(`/projects/${PROJECT_ID}/leave$`))
    expect(options.method).toBe('POST')
  })
})
