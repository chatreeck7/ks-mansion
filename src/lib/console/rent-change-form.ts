import { parseFigure } from '@/lib/format/figure';
import { formatThaiDate, formatThaiMonth } from '@/lib/format/thai';
import type { Bill } from '@/lib/models/bill';
import { cycleFor, cycleFromId, nextCycle, type BillingCycle } from '@/lib/models/billing-cycle';
import type { Lease } from '@/lib/models/lease';
import { rentRateFor, type RentChange, type RentChangeDraft } from '@/lib/models/rent-change';

/**
 * เปลี่ยนค่าเช่าโดยไม่ต้องจบสัญญา — the rules behind the form.
 *
 * Pure: the page reads the sheets and renders, this decides.
 *
 * **Only cycles not yet billed for this lease.** A bill keeps its own
 * figures, so a change dated into a cycle that already has a bill would
 * leave that bill at the old rate while the screen says the new one. The
 * admin cancels that bill first (bill page → ยกเลิกบิล), and the cycle comes
 * back. Nor is a change back-dated past the current month: a rate for a
 * month already paid is a refund conversation, not a rate.
 */

/** How many cycles ahead the form offers. A rise is announced months ahead, not years. */
const HORIZON = 12;

/** The latest cycle this lease has a live bill for, or null. */
function lastBilledCycle(leaseId: string, bills: readonly Bill[]): string | null {
  let last: string | null = null;
  for (const bill of bills) {
    if (bill.leaseId !== leaseId || bill.archived) continue;
    if (last === null || bill.cycle > last) last = bill.cycle;
  }
  return last;
}

/** "ค่าเช่าเดือน ม.ค. 2570 · ออกบิล 26 ธ.ค. 2569" — what the family means by "from when". */
export function rentChangeCycleLabel(cycle: BillingCycle): string {
  return `ค่าเช่าเดือน ${formatThaiMonth(cycle.rentMonth)} · ออกบิล ${formatThaiDate(cycle.issueDate)}`;
}

/** The label for a stored cycle id, falling back to the id itself. */
export function rentChangeCycleIdLabel(cycleId: string): string {
  const cycle = cycleFromId(cycleId);
  return cycle ? rentChangeCycleLabel(cycle) : cycleId;
}

/**
 * The cycles a change may take effect from, soonest first: from this month's
 * cycle (or the one after the last bill, if that is later) up to a year
 * ahead, stopping where the lease ends.
 */
export function rentChangeCycles(
  lease: Pick<Lease, 'id' | 'endDate'>,
  bills: readonly Bill[],
  now: Date,
): BillingCycle[] {
  let cycle = cycleFor(now);
  const billed = lastBilledCycle(lease.id, bills);
  while (billed !== null && cycle.id <= billed) cycle = nextCycle(cycle);

  const cycles: BillingCycle[] = [];
  while (cycles.length < HORIZON) {
    // A lease that has ended before a cycle is issued is not billed on it.
    if (lease.endDate && cycle.issueDate.getTime() > lease.endDate.getTime()) break;
    cycles.push(cycle);
    cycle = nextCycle(cycle);
  }
  return cycles;
}

export interface RentChangeFormValues {
  effectiveCycle: string;
  rentRate: string;
  note: string;
}

export type RentChangeFormResult =
  | { draft: RentChangeDraft; errors?: undefined }
  | { draft?: undefined; errors: Partial<Record<keyof RentChangeFormValues, string>> };

export function rentChangeFromForm(
  values: RentChangeFormValues,
  lease: Pick<Lease, 'id' | 'rentRate'>,
  cycles: readonly BillingCycle[],
  changes: readonly RentChange[],
): RentChangeFormResult {
  const errors: Partial<Record<keyof RentChangeFormValues, string>> = {};

  const cycle = cycles.find((candidate) => candidate.id === values.effectiveCycle.trim());
  if (!cycle) errors.effectiveCycle = 'เลือกรอบบิลที่จะเริ่มใช้ค่าเช่าใหม่';

  const rate = parseFigure(values.rentRate);
  if (values.rentRate.trim() === '') errors.rentRate = 'ใส่ค่าเช่าใหม่';
  else if (rate === null || !Number.isInteger(rate) || rate <= 0) errors.rentRate = 'ค่าเช่าต้องเป็นจำนวนเต็มบาท มากกว่า 0';

  if (cycle && rate !== null && !errors.rentRate) {
    const before = rentRateFor(lease, changes, { id: cycle.id });
    if (before === rate) errors.rentRate = `รอบนี้ค่าเช่าก็เป็น ${rate.toLocaleString('en-US')} บาทอยู่แล้ว`;
  }

  if (Object.keys(errors).length > 0 || !cycle || rate === null) return { errors };
  return { draft: { leaseId: lease.id, effectiveCycle: cycle.id, rentRate: rate, note: values.note.trim() } };
}

/**
 * Why a recorded change can no longer be cancelled, or null if it can: a
 * bill has gone out at its rate. Cancel that bill first, as with the lease.
 */
export function rentChangeCancelBlocker(change: RentChange, bills: readonly Bill[]): string | null {
  const billed = bills.filter(
    (bill) => bill.leaseId === change.leaseId && !bill.archived && bill.cycle >= change.effectiveCycle,
  );
  if (billed.length === 0) return null;
  return `ออกบิลด้วยค่าเช่านี้แล้ว ${billed.length} ใบ — ยกเลิกบิลก่อน ถ้าจะยกเลิกการเปลี่ยนนี้`;
}
