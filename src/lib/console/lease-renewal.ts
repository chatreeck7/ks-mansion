import type { BillingCycle } from '@/lib/models/billing-cycle';
import { cycleFor, nextCycle } from '@/lib/models/billing-cycle';
import type { Lease } from '@/lib/models/lease';
import { rentRateFor, type RentChange, type RentChangeDraft } from '@/lib/models/rent-change';
import { formatThaiDate } from '@/lib/format/thai';
import { dateFromInput } from './lease-form';
import { rentChangeFromForm } from './rent-change-form';

/**
 * ต่อสัญญา — renewing a tenancy **on the same lease row** (owner's choice).
 *
 * The building's contract has no expiry, only a minimum stay, so a renewal
 * is not a new tenancy: the tenant never left, the deposit never moved, and
 * the movement register and the bills must not see a move-out and a
 * move-in. What changes is what is re-signed:
 *
 * - **`signedDate` becomes the renewal date**, so the contract printed after
 *   it carries the day it was signed again. The date it replaces is
 *   appended to `earlierSignedDates`, so every signing stays on record.
 * - **The end date** is cleared (open-ended again — a tenant who gave notice
 *   and then stayed) or set to a new day; `endReason` is cleared either way,
 *   since the lease is running.
 * - **A new rent, if any**, is a `rent_changes` row from a bill cycle, the
 *   same as เปลี่ยนค่าเช่า — never a rewrite of `rentRate`, which past bills
 *   were worked from.
 *
 * Pure; the page does the writes.
 */

/** Why this lease cannot be renewed, or null. */
export function renewalBlocker(lease: Pick<Lease, 'archived' | 'endDate' | 'endReason'>, now: Date): string | null {
  if (lease.archived) return 'สัญญานี้ถูกยกเลิกไปแล้ว';
  if (lease.endReason === 'absconded') return 'สัญญานี้จบเพราะผู้เช่าหนี — ถ้ากลับมาเช่าใหม่ ให้ทำสัญญาใหม่';
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (lease.endDate && lease.endDate.getTime() < today) {
    return 'สัญญานี้สิ้นสุดไปแล้ว ผู้เช่าย้ายออกแล้ว — ถ้ากลับมาเช่าใหม่ ให้ทำสัญญาใหม่';
  }
  return null;
}

export interface RenewalFormValues {
  renewedOn: string;
  /** 'open' — no end date; 'date' — ends on `endDate`. */
  endMode: string;
  endDate: string;
  /** Blank: the rent stays as it is. From the first bill on or after `renewedOn`. */
  rentRate: string;
  note: string;
}

export type RenewalErrors = Partial<Record<keyof RenewalFormValues, string>>;

export type RenewalResult =
  | { lease: Pick<Lease, 'signedDate' | 'earlierSignedDates' | 'endDate' | 'endReason'>; rentChange: RentChangeDraft | null; errors?: undefined }
  | { errors: RenewalErrors; lease?: undefined; rentChange?: undefined };

export function renewalFromForm(
  values: RenewalFormValues,
  lease: Pick<Lease, 'id' | 'rentRate' | 'startDate' | 'signedDate' | 'earlierSignedDates'>,
  cycles: readonly BillingCycle[],
  changes: readonly RentChange[],
): RenewalResult {
  const errors: RenewalErrors = {};

  const renewedOn = dateFromInput(values.renewedOn);
  if (!renewedOn) errors.renewedOn = 'ใส่วันที่ต่อสัญญา';
  else if (renewedOn.getTime() < lease.startDate.getTime()) errors.renewedOn = 'วันที่ต่อสัญญาต้องไม่ก่อนวันเริ่มเช่า';
  // The history is kept in order: a renewal comes after the last signing.
  // The same day again is a form sent twice, not a second renewal.
  else if (lease.signedDate && renewedOn.getTime() <= lease.signedDate.getTime()) {
    errors.renewedOn = `วันที่ต่อสัญญาต้องหลังวันทำสัญญาครั้งล่าสุด (${formatThaiDate(lease.signedDate)})`;
  }

  let endDate: Date | null = null;
  if (values.endMode === 'date') {
    endDate = dateFromInput(values.endDate);
    if (!endDate) errors.endDate = 'ใส่วันสิ้นสุดใหม่ หรือเลือก "ไม่กำหนด"';
    else if (renewedOn && endDate.getTime() <= renewedOn.getTime()) errors.endDate = 'วันสิ้นสุดต้องหลังวันที่ต่อสัญญา';
  } else if (values.endMode !== 'open') {
    errors.endMode = 'เลือกว่าสัญญาจะสิ้นสุดเมื่อไร';
  }

  let rentChange: RentChangeDraft | null = null;
  if (values.rentRate.trim() !== '' && renewedOn) {
    // One rule for the bill and the paper: the new rent starts on the first
    // bill after the renewal, which is also the rate `contractRentRate`
    // prints on the renewed contract.
    const first = firstBillOnOrAfter(renewedOn);
    if (!cycles.some((cycle) => cycle.id === first.id)) {
      errors.rentRate = `บิลแรกหลังวันต่อสัญญา (ออก ${formatThaiDate(first.issueDate)}) ออกไปแล้ว หรือไกลเกินไป — ยกเลิกบิลนั้นก่อน หรือแก้วันที่ต่อสัญญา`;
    } else {
      const rent = rentChangeFromForm(
        { effectiveCycle: first.id, rentRate: values.rentRate, note: values.note },
        lease,
        cycles,
        changes,
      );
      if (rent.errors) Object.assign(errors, { rentRate: rent.errors.rentRate ?? rent.errors.effectiveCycle });
      else rentChange = { ...rent.draft, note: rent.draft.note || 'ต่อสัญญา' };
    }
  }

  if (Object.keys(errors).length > 0 || !renewedOn) return { errors };
  const earlierSignedDates = lease.signedDate ? [...lease.earlierSignedDates, lease.signedDate] : [...lease.earlierSignedDates];
  return { lease: { signedDate: renewedOn, earlierSignedDates, endDate, endReason: null }, rentChange };
}

/**
 * The monthly rent a printed contract states: the rate on the first bill
 * issued on or after the day it was signed.
 *
 * For a lease never renewed that is the rate signed at move-in, as before. A
 * renewal that also raised the rent from that bill prints the new rate — the
 * figure the tenant just signed for.
 */
export function contractRentRate(
  lease: Pick<Lease, 'id' | 'rentRate' | 'signedDate' | 'startDate'>,
  changes: readonly RentChange[],
): number {
  return rentRateFor(lease, changes, firstBillOnOrAfter(lease.signedDate ?? lease.startDate));
}

/** The first bill issued on or after a day — the 26th of that month, or of the next. */
export function firstBillOnOrAfter(date: Date): BillingCycle {
  const cycle = cycleFor(date);
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return cycle.issueDate.getTime() < day ? nextCycle(cycle) : cycle;
}

/** Every signing of a lease, oldest first — the first one, then each ต่อสัญญา. */
export function signingDates(lease: Pick<Lease, 'signedDate' | 'earlierSignedDates'>): Date[] {
  return lease.signedDate ? [...lease.earlierSignedDates, lease.signedDate] : [...lease.earlierSignedDates];
}
