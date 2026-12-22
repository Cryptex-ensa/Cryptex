import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// TOTP (RFC 6238) sur HOTP (RFC 4226) : HMAC-SHA1, 6 chiffres, pas de 30 secondes.
// Compatible avec Google Authenticator, Microsoft Authenticator, Authy, 1Password…

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
export const TOTP_ISSUER = 'Cryptex';
const CODE_PATTERN = /^\d{6}$/;

export function base32Encode(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = ((value << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function base32Decode(text) {
  const clean = text.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase();
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Clé base32 invalide.');
    value = ((value << 5) | index) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/** Nouvelle clé secrète : 20 octets aléatoires (160 bits, recommandé par la RFC 4226), en base32. */
export function generateTotpSecret() {
  return base32Encode(randomBytes(20));
}

export function hotp(secretBytes, counter, digits = TOTP_DIGITS) {
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', secretBytes).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(binary).padStart(digits, '0');
}

export function totpStep(nowMs = Date.now()) {
  return Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);
}

export function totpCode(secret, nowMs = Date.now()) {
  return hotp(base32Decode(secret), totpStep(nowMs));
}

/**
 * Vérifie un code à 6 chiffres. Tolère un pas d'écart (± 30 s) pour les horloges décalées.
 * Refuse tout pas déjà utilisé (lastStep) : un code ne sert qu'une fois.
 * Renvoie le pas accepté, ou null.
 */
export function verifyTotp(secret, code, { nowMs = Date.now(), window = 1, lastStep = null } = {}) {
  if (typeof code !== 'string' || !CODE_PATTERN.test(code)) return null;
  const secretBytes = base32Decode(secret);
  const current = totpStep(nowMs);
  for (let step = current - window; step <= current + window; step += 1) {
    if (lastStep !== null && step <= lastStep) continue;
    const expected = Buffer.from(hotp(secretBytes, step));
    if (timingSafeEqual(expected, Buffer.from(code))) return step;
  }
  return null;
}

export function otpauthUrl(email, secret) {
  const label = encodeURIComponent(`${TOTP_ISSUER}:${email}`);
  const params = new URLSearchParams({
    secret,
    issuer: TOTP_ISSUER,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params}`;
}
