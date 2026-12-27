import { describe, it, expect } from 'vitest';
import { buildAuditWhere } from '../../../src/services/audit-journal.js';

describe('UNIT - Construction des filtres du journal', () => {
  it('sans filtre : seulement le projet', () => {
    expect(buildAuditWhere('p1')).toEqual({ projetId: 'p1' });
  });

  it('combine tous les filtres', () => {
    const where = buildAuditWhere('p1', {
      type: 'AJOUT_SECRET', auteur: 'u1', env: 'PROD', resultat: 'REFUSE',
      du: '2026-01-10', au: '2026-01-11',
    });
    expect(where).toEqual({
      projetId: 'p1',
      type: 'AJOUT_SECRET',
      auteurId: 'u1',
      environnement: 'PROD',
      resultat: 'REFUSE',
      dateHeure: {
        gte: new Date('2026-01-10T00:00:00.000Z'),
        lte: new Date('2026-01-11T23:59:59.999Z'),
      },
    });
  });

  it.each([
    [{ du: '2026-01-10' }, { gte: new Date('2026-01-10T00:00:00.000Z') }],
    [{ au: '2026-01-10' }, { lte: new Date('2026-01-10T23:59:59.999Z') }],
  ])('accepte une seule borne %o', (filters, dateHeure) => {
    expect(buildAuditWhere('p1', filters).dateHeure).toEqual(dateHeure);
  });
});