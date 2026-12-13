import { describe, expect, it } from 'vitest';
import { leaseAtCycle, rentChangesFor, rentRateFor, type RentChange } from './rent-change';

const lease = { id: 'l-1', rentRate: 2200 };
const change = (id: string, effectiveCycle: string, rentRate: number, extra: Partial<RentChange> = {}): RentChange => ({
  id, leaseId: 'l-1', effectiveCycle, rentRate, note: '', archived: false, ...extra,
});
const CHANGES = [change('b', '2026-07', 2600), change('a', '2025-07', 2400), change('x', '2025-01', 1, { archived: true })];

describe('rentChangesFor', () => {
  it('lists one lease’s live changes, oldest first', () => {
    expect(rentChangesFor('l-1', [...CHANGES, change('o', '2025-02', 5, { leaseId: 'l-2' })]).map((c) => c.id)).toEqual(['a', 'b']);
  });
});

describe('rentRateFor', () => {
  it('is the signed rate before any change', () => {
    expect(rentRateFor(lease, CHANGES, { id: '2025-06' })).toBe(2200);
  });
  it('switches on the effective cycle itself', () => {
    expect(rentRateFor(lease, CHANGES, { id: '2025-07' })).toBe(2400);
    expect(rentRateFor(lease, CHANGES, { id: '2026-06' })).toBe(2400);
  });
  it('takes the latest change that has come', () => {
    expect(rentRateFor(lease, CHANGES, { id: '2027-01' })).toBe(2600);
  });
  it('ignores a cancelled change', () => {
    expect(rentRateFor(lease, [change('x', '2025-01', 1, { archived: true })], { id: '2025-03' })).toBe(2200);
  });
});

describe('leaseAtCycle', () => {
  it('returns the same lease when the rate is unchanged', () => {
    expect(leaseAtCycle(lease, CHANGES, { id: '2025-06' })).toBe(lease);
  });
  it('returns a copy at the cycle rate otherwise', () => {
    const billed = leaseAtCycle(lease, CHANGES, { id: '2025-08' });
    expect(billed).toEqual({ id: 'l-1', rentRate: 2400 });
    expect(lease.rentRate).toBe(2200);
  });
});
