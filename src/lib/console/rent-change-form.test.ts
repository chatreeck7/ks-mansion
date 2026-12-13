import { describe, expect, it } from 'vitest';
import { makeBill, makeLease } from '@/lib/test-support/fixtures';
import type { RentChange } from '@/lib/models/rent-change';
import { rentChangeCancelBlocker, rentChangeCycles, rentChangeFromForm } from './rent-change-form';

const NOW = new Date(2026, 11, 13); // 13 ธ.ค. 2569
const lease = makeLease({ id: 'l-1', rentRate: 2200, endDate: null });
const change = (effectiveCycle: string, rentRate: number): RentChange => ({
  id: `rc-${effectiveCycle}`, leaseId: 'l-1', effectiveCycle, rentRate, note: '', archived: false,
});

describe('rentChangeCycles', () => {
  it('starts at this month’s cycle when it is not billed yet, a year ahead', () => {
    const ids = rentChangeCycles(lease, [], NOW).map((c) => c.id);
    expect(ids[0]).toBe('2026-12');
    expect(ids).toHaveLength(12);
  });

  it('starts after the last live bill of this lease', () => {
    const bills = [
      makeBill({ id: 'b1', leaseId: 'l-1', cycle: '2026-12' }),
      makeBill({ id: 'b2', leaseId: 'l-1', cycle: '2027-01', archived: true }),
      makeBill({ id: 'b3', leaseId: 'l-other', cycle: '2027-03' }),
    ];
    expect(rentChangeCycles(lease, bills, NOW)[0]!.id).toBe('2027-01');
  });

  it('stops where the lease ends', () => {
    const ending = { ...lease, endDate: new Date(2027, 2, 31) };
    expect(rentChangeCycles(ending, [], NOW).map((c) => c.id)).toEqual(['2026-12', '2027-01', '2027-02', '2027-03']);
  });
});

describe('rentChangeFromForm', () => {
  const cycles = rentChangeCycles(lease, [], NOW);

  it('makes a draft', () => {
    expect(rentChangeFromForm({ effectiveCycle: '2027-01', rentRate: '2,500', note: ' ขึ้นประจำปี ' }, lease, cycles, [])).toEqual({
      draft: { leaseId: 'l-1', effectiveCycle: '2027-01', rentRate: 2500, note: 'ขึ้นประจำปี' },
    });
  });

  it('refuses a cycle that is not offered', () => {
    expect(rentChangeFromForm({ effectiveCycle: '2026-10', rentRate: '2500', note: '' }, lease, cycles, []).errors?.effectiveCycle).toBeTruthy();
  });

  it.each(['', '0', '-5', '25.5', 'abc'])('refuses the rate "%s"', (rentRate) => {
    expect(rentChangeFromForm({ effectiveCycle: '2027-01', rentRate, note: '' }, lease, cycles, []).errors?.rentRate).toBeTruthy();
  });

  it('refuses a rate that is already the rate for that cycle', () => {
    expect(rentChangeFromForm({ effectiveCycle: '2027-01', rentRate: '2200', note: '' }, lease, cycles, []).errors?.rentRate).toMatch(/อยู่แล้ว/);
    expect(rentChangeFromForm({ effectiveCycle: '2027-02', rentRate: '2500', note: '' }, lease, cycles, [change('2027-01', 2500)]).errors?.rentRate).toMatch(/อยู่แล้ว/);
  });
});

describe('rentChangeCancelBlocker', () => {
  it('allows cancelling a change nothing has been billed at', () => {
    expect(rentChangeCancelBlocker(change('2027-01', 2500), [makeBill({ leaseId: 'l-1', cycle: '2026-12' })])).toBeNull();
  });
  it('blocks once a bill has gone out at it', () => {
    expect(rentChangeCancelBlocker(change('2027-01', 2500), [makeBill({ leaseId: 'l-1', cycle: '2027-02' })])).toMatch(/1 ใบ/);
  });
});
