export type SeatsLive = Record<string, { status: string; heldBy: string | null }>;

export interface SeatChange {
  seatId: string;
  status: string;
  heldBy: string | null;
}

/** Áp delta theo phiên bản: cũ/trùng thì bỏ, nhảy cóc thì báo gap để xin snapshot. Không sửa object cũ. */
export function applyDelta(
  cur: { version: number; seats: SeatsLive },
  d: { version: number; changes: SeatChange[] },
): { kind: 'applied' | 'stale' | 'gap'; next?: { version: number; seats: SeatsLive } } {
  if (d.version <= cur.version) return { kind: 'stale' };
  if (d.version > cur.version + 1) return { kind: 'gap' };
  const seats = { ...cur.seats };
  for (const c of d.changes) seats[c.seatId] = { status: c.status, heldBy: c.heldBy };
  return { kind: 'applied', next: { version: d.version, seats } };
}
