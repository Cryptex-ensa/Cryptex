
import { describe, it, expect } from 'vitest';
import { createDecipheriv } from 'node:crypto';

import { env } from '../../../src/config/env.js';
import { encryptSecret } from '../../../src/services/encryption.js';

function decryptSecret(encrypted) {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    env.ENCRYPTION_KEY,
    Buffer.from(encrypted.iv, 'base64')
  );

  decipher.setAuthTag(
    Buffer.from(encrypted.tag, 'base64')
  );

  const decrypted = Buffer.concat([
    decipher.update(
      Buffer.from(encrypted.valeurChiffree, 'base64')
    ),
    decipher.final(),
  ]);

  return decrypted.toString('utf8');
}

describe('UNIT - Chiffrement AES-256-GCM', () => {
  it('chiffre correctement une valeur', () => {
    const secret = 'MySuperSecretPassword123!';

    const encrypted = encryptSecret(secret);

    expect(encrypted.valeurChiffree).not.toBe(secret);

    expect(encrypted.iv).toBeDefined();
    expect(encrypted.tag).toBeDefined();
  });

  it('permet de retrouver la valeur avec la bonne clé', () => {
    const secret = 'DATABASE_PASSWORD';

    const encrypted = encryptSecret(secret);

    expect(decryptSecret(encrypted)).toBe(secret);
  });

  it('génère un IV différent à chaque chiffrement', () => {
    const secret = 'API_KEY';

    const first = encryptSecret(secret);
    const second = encryptSecret(secret);

    expect(first.iv).not.toBe(second.iv);
    expect(first.valeurChiffree).not.toBe(
      second.valeurChiffree
    );
  });

  it('utilise un IV de 12 octets', () => {
    const encrypted = encryptSecret('TEST');

    const iv = Buffer.from(encrypted.iv, 'base64');

    expect(iv.length).toBe(12);
  });

  it('utilise un tag de 16 octets', () => {
    const encrypted = encryptSecret('TEST');

    const tag = Buffer.from(encrypted.tag, 'base64');

    expect(tag.length).toBe(16);
  });

  it('refuse un message dont le tag a été modifié', () => {
    const encrypted = encryptSecret('SECRET');

    const modified = {
      ...encrypted,
      tag: Buffer.alloc(16, 0).toString('base64'),
    };

    expect(() => decryptSecret(modified)).toThrow();
  });

  it('refuse une valeur chiffrée modifiée', () => {
    const encrypted = encryptSecret('SECRET');

    const modified = {
      ...encrypted,
      valeurChiffree: Buffer.from('MODIFIED').toString('base64'),
    };

    expect(() => decryptSecret(modified)).toThrow();
  });
});
