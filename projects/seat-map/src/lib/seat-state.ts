import { Connection, Prices, SeatStateMap } from './model';
import { toHeldBy, toSeatStatus } from './room';

/** Cùng cấu trúc với SeatsLive của realtime; khai riêng để lib không phụ thuộc chéo. */
type LiveSeats = Record<string, { status: string; heldBy: string | null }>;

export function liveFromSnapshot(s: { seats: { seatId: string; status: string; heldBy: string | null }[] }): LiveSeats {
  const out: LiveSeats = {};
  for (const x of s.seats) out[x.seatId] = { status: x.status, heldBy: x.heldBy };
  return out;
}

/** Gộp trạng thái sống với ghế của tôi (ưu tiên nhất) và ghế vừa 409 (khi realtime chưa kịp báo). */
export function seatState(base: LiveSeats, mine: ReadonlySet<string>, taken: ReadonlySet<string>): SeatStateMap {
  const out: SeatStateMap = {};
  for (const [id, s] of Object.entries(base)) {
    const status = toSeatStatus(s.status);
    const heldBy = toHeldBy(s.heldBy);
    out[id] = heldBy ? { status, heldBy } : status;
  }
  for (const id of taken) {
    if (!base[id] || base[id].status === 'AVAILABLE') out[id] = { status: 'held', heldBy: 'online' };
  }
  for (const id of mine) out[id] = 'mine';
  return out;
}

/** Chưa có snapshot WebSocket: 5 giây đầu vẫn hiện "Trực tiếp" để khỏi nháy dải vàng lúc mới vào. */
export function shownConnection(conn: Connection, hasWs: boolean, graceOver: boolean): Connection {
  if (hasWs || conn === 'offline') return conn;
  return graceOver ? conn : 'live';
}

export function pricesOf(p: Record<string, number>): Prices {
  return { standard: p['NORMAL'] ?? 0, vip: p['VIP'] ?? 0, couple: p['COUPLE'] ?? 0 };
}
