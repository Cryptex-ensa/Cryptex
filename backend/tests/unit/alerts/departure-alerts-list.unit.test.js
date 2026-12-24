import { describe, it, expect, vi } from 'vitest';
import { listDepartureAlerts } from '../../../src/services/departure-alerts-list.js';

const CREATED = new Date('2026-12-20T10:00:00.000Z');
const secret = (id, nom, environnement) => ({ secret: { id, nom, environnement } });

function fakeDb(alerts) {
  return { alert: { findMany: vi.fn().mockResolvedValue(alerts) } };
}

describe('UNIT - listDepartureAlerts (CRY-28)', () => {
  it('lit les alertes du projet, de la plus récente à la plus ancienne, sans valeur de secret', async () => {
    const db = fakeDb([]);
    await listDepartureAlerts(db, 'p1');
    const args = db.alert.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ projetId: 'p1' });
    expect(args.orderBy[0]).toEqual({ dateCreation: 'desc' });
    const secretFields = Object.keys(args.select.secrets.select.secret.select);
    expect(secretFields).toEqual(['id', 'nom', 'environnement']);
  });

  it('renvoie la personne partie et ses secrets triés par environnement puis par nom', async () => {
    const utilisateur = { id: 'u1', nom: 'Salma', email: 's@test.loc' };
    const db = fakeDb([{
      id: 'a1',
      dateCreation: CREATED,
      utilisateur,
      secrets: [secret('s1', 'STRIPE_KEY', 'PROD'), secret('s2', 'DB_URL', 'DEV'), secret('s3', 'API_KEY', 'DEV')],
    }]);
    expect(await listDepartureAlerts(db, 'p1')).toEqual([{
      id: 'a1',
      dateCreation: CREATED,
      utilisateur,
      secrets: [
        { id: 's3', nom: 'API_KEY', env: 'DEV' },
        { id: 's2', nom: 'DB_URL', env: 'DEV' },
        { id: 's1', nom: 'STRIPE_KEY', env: 'PROD' },
      ],
    }]);
  });

  it('une alerte sans secret reste dans la liste (« aucun secret à changer »)', async () => {
    const db = fakeDb([{ id: 'a2', dateCreation: CREATED, utilisateur: {}, secrets: [] }]);
    const [alerte] = await listDepartureAlerts(db, 'p1');
    expect(alerte.secrets).toEqual([]);
  });
});
