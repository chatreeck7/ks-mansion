import { describe, expect, it } from 'vitest';
import { makeBill, makeLease } from '@/lib/test-support/fixtures';
import { leaseVoidBlockers } from './lease-void';

describe('leaseVoidBlockers', () => {
  const lease = makeLease({ id: 'l-1' });

  it('allows a lease nothing points at', () => {
    expect(leaseVoidBlockers(lease, [makeBill({ leaseId: 'l-2' })], [lease])).toEqual([]);
  });

  it('refuses while a bill was issued from it', () => {
    const blockers = leaseVoidBlockers(lease, [makeBill({ leaseId: 'l-1', cycle: '2025-03' })], [lease]);
    expect(blockers).toHaveLength(1);
    expect(blockers[0]).toContain('1 ใบ');
  });

  it('ignores bills that were themselves cancelled', () => {
    expect(leaseVoidBlockers(lease, [makeBill({ leaseId: 'l-1', archived: true })], [lease])).toEqual([]);
  });

  it('refuses while a room move continues it', () => {
    const next = makeLease({ id: 'l-2', previousLeaseId: 'l-1' });
    expect(leaseVoidBlockers(lease, [], [lease, next])).toHaveLength(1);
  });
});
