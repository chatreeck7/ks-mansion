import type { Archivable } from './archivable';
import type { BillingCycle } from './billing-cycle';
import type { Lease } from './lease';

/**
 * A change of rent on a running tenancy (เปลี่ยนค่าเช่า), without ending it.
 *
 * Kept as its own record rather than by overwriting `Lease.rentRate`:
 *
 * - **A bill can be cancelled and reissued** for the cycle before the
 *   current one (`inReissueWindow`). If the lease held only today's rate, a
 *   reissue across a change would restate last month's rent at the new rate.
 * - **The family asks "when did this room go up, and from what"**, and the
 *   answer is a list, not a field.
 *
 * `Lease.rentRate` stays what was agreed at move-in, which is what the
 * movement register prints. The rate for a given bill is `rentRateFor`; the
 * contract prints the rate at its last signing (`contractRentRate`, which
 * a renewal — ต่อสัญญา — moves).
 *
 * The unit is a billing cycle, not a date: rent is billed a month ahead on
 * the cycle's bill (see `BillingCycle.rentMonth`), so "from which bill" is
 * the question that has one answer. A date would leave the month it fell in
 * to be argued about.
 */
export interface RentChange extends Archivable {
  id: string;
  leaseId: string;
  /** Id of the first cycle (`YYYY-MM`) billed at the new rate. */
  effectiveCycle: string;
  /** Baht per month from that cycle on. */
  rentRate: number;
  /** Why — "ขึ้นค่าเช่าประจำปี", "ลดให้ เพราะ…". May be empty. */
  note: string;
}

export type RentChangeDraft = Omit<RentChange, 'id' | 'archived'>;

/** Changes for one lease, oldest effective cycle first. Archived ones are gone. */
export function rentChangesFor(leaseId: string, changes: readonly RentChange[]): RentChange[] {
  return changes
    .filter((change) => change.leaseId === leaseId && !change.archived)
    .sort((a, b) => a.effectiveCycle.localeCompare(b.effectiveCycle));
}

/**
 * The monthly rent a lease is billed at on a cycle: the latest change whose
 * cycle has come, or the rate signed at the start.
 */
export function rentRateFor(
  lease: Pick<Lease, 'id' | 'rentRate'>,
  changes: readonly RentChange[],
  cycle: Pick<BillingCycle, 'id'>,
): number {
  const applied = rentChangesFor(lease.id, changes).filter((change) => change.effectiveCycle <= cycle.id);
  return applied.length > 0 ? applied[applied.length - 1]!.rentRate : lease.rentRate;
}

/** The lease as it is billed on a cycle: the same lease, at that cycle's rate. */
export function leaseAtCycle<T extends Pick<Lease, 'id' | 'rentRate'>>(
  lease: T,
  changes: readonly RentChange[],
  cycle: Pick<BillingCycle, 'id'>,
): T {
  const rentRate = rentRateFor(lease, changes, cycle);
  return rentRate === lease.rentRate ? lease : { ...lease, rentRate };
}
