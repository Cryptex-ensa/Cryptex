 // Ce fichier centralise les données communes pour éviter de les 
 // recopier dans tous les tests

 
export const validRegistration = {
  nom: 'Test User',
  email: 'test-user@example.com',
  motDePasse: 'REMOVED_TEST_PASSWORD',
};

export function uniqueEmail() {
  return `qa-${crypto.randomUUID()}@example.com`;
}

export function validLogin(email = validRegistration.email) {
  return {
    email,
    motDePasse: validRegistration.motDePasse,
  };
}
