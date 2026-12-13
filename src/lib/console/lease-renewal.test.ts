import { describe, expect, it } from 'vitest';
import { makeLease } from '@/lib/test-support/fixtures';
import type { RentChange } from '@/lib/models/rent-change';
import { contractRentRate, renewalBlocker, renewalFromForm, signingDates, type RenewalFormValues } from './lease-renewal';
import { rentChangeCycles } from './rent-change-form';

const NOW = new Date(2026, 11, 13);
const lease = makeLease({
  id: 'l-1', rentRate: 2200, startDate: new Date(2025, 0, 1), endDate: new Date(2026, 11, 31), endReason: null,
  signedDate: new Date(2024, 11, 28), earlierSignedDates: [],
});
const cycles = rentChangeCycles({ id: 'l-1', endDate: null }, [], NOW);
const change = (effectiveCycle: string, rentRate: number): RentChange => ({
  id: `rc-${effectiveCycle}`, leaseId: 'l-1', effectiveCycle, rentRate, note: '', archived: false,
});
const values = (over: Partial<RenewalFormValues> = {}): RenewalFormValues => ({
  renewedOn: '2026-12-13', endMode: 'open', endDate: '', rentRate: '', note: '', ...over,
});

describe('renewalBlocker', () => {
  it('allows a running lease, even one with an end date ahead', () => {
    expect(renewalBlocker(lease, NOW)).toBeNull();
    expect(renewalBlocker({ ...lease, endDate: NOW }, NOW)).toBeNull();
  });
  it('refuses a tenancy that has ended, absconded, or was cancelled', () => {
    expect(renewalBlocker({ ...lease, endDate: new Date(2026, 10, 30) }, NOW)).toMatch(/สิ้นสุดไปแล้ว/);
    expect(renewalBlocker({ ...lease, endReason: 'absconded' }, NOW)).toMatch(/หนี/);
    expect(renewalBlocker({ ...lease, archived: true }, NOW)).toMatch(/ยกเลิก/);
  });
});

describe('renewalFromForm', () => {
  it('re-signs open-ended with no rent change', () => {
    expect(renewalFromForm(values(), lease, cycles, [])).toEqual({
      lease: { signedDate: new Date(2026, 11, 13), earlierSignedDates: [new Date(2024, 11, 28)], endDate: null, endReason: null },
      rentChange: null,
    });
  });

  it('sets a new end date after the renewal', () => {
    const result = renewalFromForm(values({ endMode: 'date', endDate: '2027-12-31' }), lease, cycles, []);
    expect(result.lease?.endDate).toEqual(new Date(2027, 11, 31));
    expect(renewalFromForm(values({ endMode: 'date', endDate: '2026-12-01' }), lease, cycles, []).errors?.endDate).toBeTruthy();
    expect(renewalFromForm(values({ endMode: 'date', endDate: '' }), lease, cycles, []).errors?.endDate).toBeTruthy();
  });

  it('starts a new rent on the first bill after the renewal, noting the renewal', () => {
    expect(renewalFromForm(values({ rentRate: '2,600' }), lease, cycles, []).rentChange).toEqual({
      leaseId: 'l-1', effectiveCycle: '2026-12', rentRate: 2600, note: 'ต่อสัญญา',
    });
    // Signed after the 26th: the next month's bill.
    expect(renewalFromForm(values({ renewedOn: '2026-12-27', rentRate: '2600' }), lease, cycles, []).rentChange?.effectiveCycle).toBe('2027-01');
  });

  it('refuses a new rent whose first bill has already gone out', () => {
    expect(renewalFromForm(values({ renewedOn: '2026-11-20', rentRate: '2600' }), lease, cycles, []).errors?.rentRate).toMatch(/ออกไปแล้ว/);
  });

  it('passes on the rent rules', () => {
    expect(renewalFromForm(values({ rentRate: '2200' }), lease, cycles, []).errors?.rentRate).toMatch(/อยู่แล้ว/);
  });

  it('refuses a missing or too-early renewal date', () => {
    expect(renewalFromForm(values({ renewedOn: '' }), lease, cycles, []).errors?.renewedOn).toBeTruthy();
    expect(renewalFromForm(values({ renewedOn: '2024-06-01' }), lease, cycles, []).errors?.renewedOn).toBeTruthy();
  });
});

describe('the signing history', () => {
  it('appends each renewal’s previous signing, oldest first', () => {
    const once = { ...lease, signedDate: new Date(2025, 11, 10), earlierSignedDates: [new Date(2024, 11, 28)] };
    expect(renewalFromForm(values(), once, cycles, []).lease?.earlierSignedDates).toEqual([
      new Date(2024, 11, 28), new Date(2025, 11, 10),
    ]);
    expect(signingDates({ signedDate: new Date(2026, 11, 13), earlierSignedDates: once.earlierSignedDates })).toHaveLength(2);
  });

  it('keeps nothing when the first signing was never recorded', () => {
    expect(renewalFromForm(values(), { ...lease, signedDate: null }, cycles, []).lease?.earlierSignedDates).toEqual([]);
  });

  it('refuses a renewal on or before the last signing', () => {
    expect(renewalFromForm(values({ renewedOn: '2024-12-28' }), { ...lease, startDate: new Date(2024, 0, 1) }, cycles, []).errors?.renewedOn).toMatch(/ครั้งล่าสุด/);
  });
});

describe('contractRentRate', () => {
  const changes = [change('2025-07', 2400), change('2027-01', 2600)];
  it('prints the rate signed at move-in on a lease never renewed', () => {
    expect(contractRentRate({ ...lease, signedDate: new Date(2024, 11, 20) }, changes)).toBe(2200);
  });
  it('prints the rate of the first bill on or after a renewal', () => {
    expect(contractRentRate({ ...lease, signedDate: new Date(2026, 11, 13) }, changes)).toBe(2400);
    expect(contractRentRate({ ...lease, signedDate: new Date(2026, 11, 27) }, changes)).toBe(2600);
  });
});
