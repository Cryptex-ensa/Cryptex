import { describe, it, expect, vi } from 'vitest';
import { listAuditActions } from '../../../src/services/audit-journal.js';

const fakeDb = () => ({
  auditLog: {
    findMany: vi.fn().mockResolvedValue([{ id: 'a' }]),
    count: vi.fn().mockResolvedValue(120),
  },
});

describe('UNIT - Service du journal', () => {
  it.each([[1, 50, 0], [2, 50, 50], [3, 10, 20]])(
    'page %i, limite %i : saute %i lignes', async (page, limite, skip) => {
      const db = fakeDb();
      const result = await listAuditActions(db, { projectId: 'p1', page, limite });
      expect(db.auditLog.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip, take: limite }));
      expect(result).toEqual({ actions: [{ id: 'a' }], total: 120 });
    },
  );

  it('filtre par projet, trie du plus récent au plus ancien, sans donnée sensible', async () => {
    const db = fakeDb();
    await listAuditActions(db, { projectId: 'p1', page: 1, limite: 50 });
    const [args] = db.auditLog.findMany.mock.calls[0];
    expect(args.where).toEqual({ projetId: 'p1' });
    expect(args.orderBy[0]).toEqual({ dateHeure: 'desc' });
    expect(args.select.auteur.select).toEqual({ id: true, nom: true, email: true });
    expect(db.auditLog.count).toHaveBeenCalledWith({ where: { projetId: 'p1' } });
  });
});