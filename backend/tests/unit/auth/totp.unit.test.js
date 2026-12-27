import { describe, it, expect } from 'vitest';
import {
  base32Decode, base32Encode, generateTotpSecret, hotp, otpauthUrl, totpCode, totpStep, verifyTotp,
} from '../../../src/services/totp.js';

// Vecteurs officiels de la RFC 6238 (annexe B), secret ASCII « 12345678901234567890 », SHA-1.
// La RFC donne 8 chiffres ; on vérifie les 6 derniers.
const RFC_SECRET = Buffer.from('12345678901234567890');
const RFC_VECTORS = [
  [59, '287082'],
  [1111111109, '081804'],
  [1111111111, '050471'],
  [1234567890, '005924'],
  [2000000000, '279037'],
  [20000000000, '353130'],
];

describe('UNIT - TOTP (RFC 6238)', () => {
  it.each(RFC_VECTORS)('à t = %i s, le code est %s', (seconds, expected) => {
    expect(hotp(RFC_SECRET, Math.floor(seconds / 30))).toBe(expected);
  });

  it('encode et décode le base32 sans perte', () => {
    expect(base32Encode(RFC_SECRET)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(base32Decode('gezd gnbv gy3t qojq gezd gnbv gy3t qojq').equals(RFC_SECRET)).toBe(true);
    expect(() => base32Decode('ABC1')).toThrow();
  });

  it('génère des clés de 160 bits, toutes différentes', () => {
    const a = generateTotpSecret();
    const b = generateTotpSecret();
    expect(a).toMatch(/^[A-Z2-7]{32}$/);
    expect(base32Decode(a)).toHaveLength(20);
    expect(a).not.toBe(b);
  });

  it('accepte le code courant et ceux à ± 30 s, refuse au-delà', () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000;
    expect(verifyTotp(secret, totpCode(secret, now), { nowMs: now })).toBe(totpStep(now));
    expect(verifyTotp(secret, totpCode(secret, now - 30_000), { nowMs: now })).not.toBeNull();
    expect(verifyTotp(secret, totpCode(secret, now + 30_000), { nowMs: now })).not.toBeNull();
    expect(verifyTotp(secret, totpCode(secret, now - 90_000), { nowMs: now })).toBeNull();
  });

  it('refuse un code déjà utilisé (rejeu) ou mal formé', () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000;
    const code = totpCode(secret, now);
    expect(verifyTotp(secret, code, { nowMs: now, lastStep: totpStep(now) })).toBeNull();
    for (const bad of ['', '12345', '1234567', 'abcdef', 123456, null]) {
      expect(verifyTotp(secret, bad, { nowMs: now })).toBeNull();
    }
  });

  it("construit l'URL otpauth lue par les applications", () => {
    const url = new URL(otpauthUrl('hiba@test.loc', 'ABCDEF'));
    expect(url.protocol).toBe('otpauth:');
    expect(url.host).toBe('totp')
    expect(decodeURIComponent(url.pathname)).toBe('/Cryptex:hiba@test.loc');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      secret: 'ABCDEF', issuer: 'Cryptex', algorithm: 'SHA1', digits: '6', period: '30',
    });
  });
});
