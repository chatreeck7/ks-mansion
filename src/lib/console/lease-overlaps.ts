import { overlappingLeases, type Lease } from '@/lib/models/lease';
import { inWalkingOrder, type Room } from '@/lib/models/room';

/**
 * สัญญาที่ทับกัน — rooms whose sheet already holds two leases over the
 * same days, for the health page.
 *
 * The store refuses a new overlap, but cannot undo one that was saved before
 * that rule, or typed into the sheet by hand. This finds them so they can be
 * fixed one room at a time: record the earlier lease's end date, or cancel
 * the one that was entered by mistake. It reports; it never fixes.
 */

export interface RoomOverlap {
  roomId: string;
  roomLabel: string;
  /** Each clashing pair once, earlier start first. */
  pairs: [Lease, Lease][];
}

export function leaseOverlaps(leases: readonly Lease[], rooms: readonly Room[]): RoomOverlap[] {
  const byRoom = new Map<string, [Lease, Lease][]>();
  const live = leases
    .filter((lease) => !lease.archived)
    .sort((a, b) => a.startDate.getTime() - b.startDate.getTime() || a.id.localeCompare(b.id));

  live.forEach((lease, index) => {
    // Only leases after this one, so each pair is found once.
    for (const later of overlappingLeases(live.slice(index + 1), lease)) {
      const pairs = byRoom.get(lease.roomId) ?? [];
      pairs.push([lease, later]);
      byRoom.set(lease.roomId, pairs);
    }
  });

  const known = inWalkingOrder(rooms.filter((room) => byRoom.has(room.id)));
  const result: RoomOverlap[] = known.map((room) => ({
    roomId: room.id,
    roomLabel: room.label,
    pairs: byRoom.get(room.id)!,
  }));
  // A lease on a room the rooms tab does not list still clashes; show it last.
  for (const [roomId, pairs] of byRoom) {
    if (!known.some((room) => room.id === roomId)) result.push({ roomId, roomLabel: roomId, pairs });
  }
  return result;
}
