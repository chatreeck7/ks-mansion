import type { RentChange, RentChangeDraft } from '@/lib/models/rent-change';

export interface RentChangeRepository {
  /** Excludes archived (cancelled) changes. */
  listRentChanges(): Promise<RentChange[]>;
  listRentChangesForLease(leaseId: string): Promise<RentChange[]>;
  getRentChange(id: string): Promise<RentChange | null>;

  /** Refuses a second change for the same lease and cycle — cancel the first instead. */
  createRentChange(draft: RentChangeDraft): Promise<RentChange>;
  /** Soft delete: the row stays, marked archived. */
  archiveRentChange(id: string): Promise<RentChange>;
}
