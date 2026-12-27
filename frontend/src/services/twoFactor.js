import { request } from './api'

/** GET /auth/2fa/status → { active } */
export function fetchTwoFactorStatus() {
  return request('/auth/2fa/status')
}

/** POST /auth/2fa/setup → { cle, otpauthUrl } (la clé n'est donnée qu'à ce moment-là) */
export function setupTwoFactor() {
  return request('/auth/2fa/setup', { method: 'POST' })
}

/** POST /auth/2fa/enable { code } → { active: true } */
export function enableTwoFactor(code) {
  return request('/auth/2fa/enable', { method: 'POST', body: JSON.stringify({ code }) })
}

/** POST /auth/2fa/disable { code } → { active: false } */
export function disableTwoFactor(code) {
  return request('/auth/2fa/disable', { method: 'POST', body: JSON.stringify({ code }) })
}

/** POST /auth/2fa/verify { jetonTemporaire, code } → { jeton } (2e étape de la connexion) */
export function verifyTwoFactor(jetonTemporaire, code) {
  return request('/auth/2fa/verify', { method: 'POST', body: JSON.stringify({ jetonTemporaire, code }) })
}

/** Ne garde que les chiffres, 6 au maximum (collage « 123 456 » accepté). */
export function cleanCode(value) {
  return value.replace(/\D/g, '').slice(0, 6)
}
