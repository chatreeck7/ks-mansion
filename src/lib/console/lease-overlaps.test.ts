import { describe, expect, it } from 'vitest';
import { makeLease, makeRoom } from '@/lib/test-support/fixtures';
import { leaseOverlaps } from './lease-overlaps';

const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);
const rooms = [makeRoom({ id: '102', label: '102' }), makeRoom({ id: '101', label: '101' })];

describe('leaseOverlaps', () => {
  it('finds nothing when every room has one tenancy at a time', () => {
    const leases = [
      makeLease({ id: 'a', roomId: '101', startDate: d(2024, 1, 1), endDate: d(2025, 1, 15) }),
      makeLease({ id: 'b', roomId: '101', startDate: d(2025, 1, 15), endDate: null }),
    ];
    expect(leaseOverlaps(leases, rooms)).toEqual([]);
  });

  it('lists each clashing pair once, rooms in walking order', () => {
    const a = makeLease({ id: 'a', roomId: '102', startDate: d(2025, 1, 1), endDate: null });
    const b = makeLease({ id: 'b', roomId: '102', startDate: d(2025, 6, 1), endDate: null });
    const c = makeLease({ id: 'c', roomId: '101', startDate: d(2025, 1, 1), endDate: null });
    const e = makeLease({ id: 'e', roomId: '101', startDate: d(2025, 3, 1), endDate: d(2025, 4, 1) });
    const result = leaseOverlaps([b, a, e, c], rooms);
    expect(result.map((r) => r.roomLabel)).toEqual(['101', '102']);
    expect(result[1]!.pairs.map(([x, y]) => [x.id, y.id])).toEqual([['a', 'b']]);
  });

  it('ignores archived leases', () => {
    const leases = [
      makeLease({ id: 'a', roomId: '101', startDate: d(2025, 1, 1), endDate: null }),
      makeLease({ id: 'b', roomId: '101', startDate: d(2025, 2, 1), endDate: null, archived: true }),
    ];
    expect(leaseOverlaps(leases, rooms)).toEqual([]);
  });
});
