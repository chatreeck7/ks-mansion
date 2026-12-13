import { describe, expect, it } from 'vitest';
import { createInMemorySheets } from '../memory/in-memory-sheets';
import { createSheetsRentChangeRepository, RENT_CHANGES_TAB } from './sheets-rent-change-repository';

const HEADER = [...RENT_CHANGES_TAB.contract.columns];

function row(overrides: Partial<Record<string, string>> = {}): string[] {
  const defaults: Record<string, string> = {
    id: 'rc-001', lease_id: 'l-001', effective_cycle: '2026-12', rent_rate: '2,500', note: 'ขึ้นประจำปี', archived: '',
  };
  const merged: Record<string, string | undefined> = { ...defaults, ...overrides };
  return HEADER.map((c) => merged[c] ?? '');
}

const repo = (rows: string[][]) => createSheetsRentChangeRepository(createInMemorySheets({ rent_changes: [HEADER, ...rows] }));

describe('createSheetsRentChangeRepository', () => {
  it('parses a well-formed row', async () => {
    expect(await repo([row()]).listRentChanges()).toEqual([
      { id: 'rc-001', leaseId: 'l-001', effectiveCycle: '2026-12', rentRate: 2500, note: 'ขึ้นประจำปี', archived: false },
    ]);
  });

  it.each(['2569-12', '2026-13', '12/2026', 'ธ.ค. 2569'])('refuses the cycle "%s"', async (cycle) => {
    await expect(repo([row({ effective_cycle: cycle })]).listRentChanges()).rejects.toThrow(/effective_cycle/);
  });

  it('refuses a negative rate', async () => {
    await expect(repo([row({ rent_rate: '-1' })]).listRentChanges()).rejects.toThrow(/rent_rate/);
  });

  it('creates a change and lists it for its lease only', async () => {
    const r = repo([row()]);
    const made = await r.createRentChange({ leaseId: 'l-002', effectiveCycle: '2027-01', rentRate: 3100, note: '  ลดให้  ' });
    expect(made).toMatchObject({ leaseId: 'l-002', rentRate: 3100, note: 'ลดให้', archived: false });
    expect((await r.listRentChangesForLease('l-002')).map((c) => c.id)).toEqual([made.id]);
  });

  it('refuses a second change for the same lease and cycle until the first is cancelled', async () => {
    const r = repo([row()]);
    const again = { leaseId: 'l-001', effectiveCycle: '2026-12', rentRate: 2600, note: '' };
    await expect(r.createRentChange(again)).rejects.toThrow(/รอบบิลนี้/);
    await r.archiveRentChange('rc-001');
    await expect(r.createRentChange(again)).resolves.toMatchObject({ rentRate: 2600 });
  });
});
