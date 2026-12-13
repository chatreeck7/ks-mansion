import type { Bill } from '@/lib/models/bill';
import { cycleFromId, cycleLabel } from '@/lib/models/billing-cycle';
import type { Lease } from '@/lib/models/lease';

/**
 * ยกเลิกสัญญาที่บันทึกผิด — what stands in the way.
 *
 * Cancelling is for a lease that should never have existed: the wrong room,
 * the wrong person, a duplicate. It archives the row (soft delete, sheet
 * rule 7), so the room and the tenant read as if it was never entered.
 * That is only honest while nothing else has been built on it:
 *
 * - **A bill.** Bills are append-only and keep their own figures; a bill
 *   pointing at a lease that has vanished is a charge nobody can explain.
 *   Cancel the bill first (bill page → ยกเลิกบิล), or, if the tenancy was
 *   real and has simply ended, record its end instead.
 * - **A room move that continues it.** The next tenancy names this one as
 *   where it came from; removing it would cut that tenant's stay in two.
 *
 * Pure, so the rule is tested once and the page only renders it.
 */
export function leaseVoidBlockers(lease: Lease, bills: readonly Bill[], leases: readonly Lease[]): string[] {
  const blockers: string[] = [];

  const billed = bills.filter((bill) => bill.leaseId === lease.id && !bill.archived);
  if (billed.length > 0) {
    const cycles = [...new Set(billed.map((bill) => bill.cycle))]
      .sort()
      .map((id) => {
        const cycle = cycleFromId(id);
        return cycle ? cycleLabel(cycle) : id;
      });
    // A tenancy that ran a year has a dozen bills; three name the problem.
    const shown = cycles.length > 3 ? [...cycles.slice(0, 3), `และอีก ${cycles.length - 3} รอบ`] : cycles;
    blockers.push(
      `ออกบิลจากสัญญานี้แล้ว ${billed.length} ใบ (${shown.join(', ')}) — ยกเลิกบิลเหล่านั้นก่อน ` +
        'หรือถ้าผู้เช่าอยู่จริงแล้วย้ายออก ให้ใช้ "บันทึกวันสิ้นสุด" แทน',
    );
  }

  const continued = leases.filter((other) => other.previousLeaseId === lease.id && !other.archived);
  if (continued.length > 0) {
    blockers.push('มีสัญญาห้องใหม่ที่ย้ายต่อมาจากสัญญานี้ — ยกเลิกสัญญานั้นก่อน');
  }

  return blockers;
}
