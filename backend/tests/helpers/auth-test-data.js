import { randomUUID } from 'node:crypto';

export const testPassword = `Qa-${randomUUID()}-Aa1!`;

export const validRegistration = {
  nom: 'Test User',
  email: 'test-user@example.com',
  motDePasse: testPassword,
};

export function uniqueEmail() {
  return `qa-${randomUUID()}@example.com`;
}

export function validLogin(email = validRegistration.email) {
  return {
    email,
    motDePasse: testPassword,
  };
}