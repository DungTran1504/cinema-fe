import { speakVND } from '@cinema/ui';
import { HeldBy, Prices, Room, SeatData, SeatMapMode, SeatStateMap, SeatStatus, SeatType } from './model';

export const SEAT_TYPES: Record<SeatType, string> = { standard: 'Thường', vip: 'VIP', couple: 'Đôi' };
const STATE_TEXT: Record<SeatStatus, string> = {
  available: 'còn trống',
  mine: 'bạn đang chọn',
  held: 'người khác đang giữ',
  sold: 'đã bán',
  blocked: 'không bán',
};
const HELD_TEXT: Record<HeldBy, string> = { online: 'khách online đang giữ', counter: 'quầy khác đang giữ' };

type SpeakSeat = Pick<SeatData, 'label'> & Partial<Pick<SeatData, 'type' | 'status' | 'heldBy'>>;

/** "Ghế F7, VIP, 95.000 đồng, còn trống" */
export function seatAriaLabel(seat: SpeakSeat, price: number | undefined, mode: SeatMapMode): string {
  const st =
    seat.status === 'held' && mode === 'cashier' && seat.heldBy ? HELD_TEXT[seat.heldBy] : STATE_TEXT[seat.status ?? 'available'];
  return `Ghế ${seat.label}, ${SEAT_TYPES[seat.type ?? 'standard']}${price ? ', ' + speakVND(price) : ''}, ${st}`;
}

const ROW_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export interface MakeRoomOptions {
  name?: string;
  rows?: number;
  seatsPerRow?: number;
  aisleAfter?: number[];
  vip?: { rows: string[]; from: number; to: number };
  coupleRows?: string[];
  numbering?: 'ltr' | 'rtl';
}

/** Dựng phòng: số hàng × số ghế mỗi hàng, lối đi sau ghế thứ n, khối VIP, hàng ghế đôi. */
export function makeRoom({
  name = 'Phòng',
  rows = 8,
  seatsPerRow = 12,
  aisleAfter = [],
  vip,
  coupleRows = [],
  numbering = 'ltr',
}: MakeRoomOptions): Room {
  const cols = seatsPerRow + aisleAfter.length;
  const colOf = (n: number) => n - 1 + aisleAfter.filter((a) => n > a).length;
  const blocks: [number, number][] = [];
  let start = 1;
  for (const a of [...aisleAfter, seatsPerRow]) {
    blocks.push([start, a]);
    start = a + 1;
  }
  const out: Room['rows'] = [];
  for (let r = 0; r < rows; r++) {
    const label = ROW_LABELS[r];
    const cells: SeatData[] = [];
    const cell = (number: number, type: SeatType, col: number, span: 1 | 2): SeatData => ({
      id: label + number,
      label: label + number,
      row: label,
      number,
      type,
      status: 'available',
      col,
      span,
    });
    if (coupleRows.includes(label)) {
      let num = 1;
      for (const [a, b] of blocks) for (let n = a; n + 1 <= b; n += 2) cells.push(cell(num++, 'couple', colOf(n), 2));
    } else {
      for (let n = 1; n <= seatsPerRow; n++) {
        const isVip = !!vip && vip.rows.includes(label) && n >= vip.from && n <= vip.to;
        cells.push(cell(n, isVip ? 'vip' : 'standard', colOf(n), 1));
      }
    }
    if (numbering === 'rtl') {
      const nums = cells.map((c) => c.number).reverse();
      cells.forEach((c, i) => {
        c.number = nums[i];
        c.id = c.label = label + c.number;
      });
    }
    out.push({ label, cells });
  }
  return { name, cols, rows: out };
}

export const PRICES: Prices = { standard: 75000, vip: 95000, couple: 180000 };

export const ROOMS = {
  p1: () => makeRoom({ name: 'Phòng 1', rows: 8, seatsPerRow: 12, coupleRows: ['H'] }),
  p3: () =>
    makeRoom({
      name: 'Phòng 3',
      rows: 12,
      seatsPerRow: 18,
      aisleAfter: [4, 14],
      vip: { rows: ['E', 'F', 'G', 'H'], from: 5, to: 14 },
      coupleRows: ['L'],
    }),
  p5: () =>
    makeRoom({
      name: 'Phòng 5',
      rows: 16,
      seatsPerRow: 24,
      aisleAfter: [6, 18],
      vip: { rows: ['G', 'H', 'I', 'J'], from: 7, to: 18 },
      coupleRows: ['P'],
    }),
};

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface SampleOptions {
  soldRatio?: number;
  held?: number;
  blocked?: number;
  mine?: string[];
  seed?: number;
}

/** Tình huống mẫu §12: ~55% đã bán, 6 ghế người khác giữ, 2 ghế hỏng, khách đang chọn F7, F8. */
export function sampleState(
  room: Room,
  { soldRatio = 0.55, held = 6, blocked = 2, mine = ['F7', 'F8'], seed = 7 }: SampleOptions = {},
): SeatStateMap {
  const r = rng(seed);
  const all = room.rows.flatMap((x) => x.cells);
  const st: SeatStateMap = {};
  mine.forEach((id) => (st[id] = { status: 'mine' }));
  const free = () => all.filter((c) => !st[c.id]);
  // ghế hỏng ở mép
  free()
    .filter((c) => c.number === 1 || c.number === 18)
    .slice(0, 40)
    .sort(() => r() - 0.5)
    .slice(0, blocked)
    .forEach((c) => (st[c.id] = { status: 'blocked' }));
  // đã bán: ưu tiên hàng giữa
  const mid = room.rows.length / 2;
  free().forEach((c) => {
    const ri = ROW_LABELS.indexOf(c.row);
    const w = 1 - (Math.abs(ri - mid) / room.rows.length) * 0.9;
    if (r() < soldRatio * w * 1.25) st[c.id] = { status: 'sold' };
  });
  free()
    .sort(() => r() - 0.5)
    .slice(0, held)
    .forEach((c, i) => (st[c.id] = { status: 'held', heldBy: i % 3 === 2 ? 'counter' : 'online' }));
  return st;
}

/** Áp trạng thái sống lên bố cục phòng. */
export function mergeState(room: Room, state: SeatStateMap): SeatData[][] {
  return room.rows.map((r) =>
    r.cells.map((c) => {
      const s = state[c.id];
      return s === undefined ? c : { ...c, ...(typeof s === 'string' ? { status: s } : s) };
    }),
  );
}

export function toSeatStatus(status: string): SeatStatus {
  switch (status) {
    case 'AVAILABLE':
      return 'available';
    case 'HELD':
    case 'PENDING_PAYMENT':
      return 'held';
    case 'SOLD':
      return 'sold';
    default:
      return 'blocked';
  }
}

export function toSeatType(t: string): SeatType {
  return t === 'VIP' ? 'vip' : t === 'COUPLE' ? 'couple' : 'standard';
}

export function toHeldBy(h: string | null): HeldBy | undefined {
  return h === 'ONLINE' ? 'online' : h === 'COUNTER' ? 'counter' : undefined;
}

export interface SnapshotSeatsLike {
  roomName: string;
  cols: number;
  rowLabels: string[];
  seats: { seatId: string; label: string; type: string; status: string; heldBy: string | null; row: number; col: number; span: number }[];
}

/** Dựng phòng từ snapshot của realtime-gateway. */
export function roomFromSnapshot(s: SnapshotSeatsLike): Room {
  const rows: Room['rows'] = s.rowLabels.map((label) => ({ label, cells: [] }));
  for (const x of s.seats) {
    const row = rows[x.row];
    if (!row) continue;
    const digits = x.label.replace(/^\D+/, '');
    const heldBy = toHeldBy(x.heldBy);
    row.cells.push({
      id: x.seatId,
      label: x.label,
      row: row.label,
      number: /^\d+$/.test(digits) ? Number(digits) : x.label,
      type: toSeatType(x.type),
      status: toSeatStatus(x.status),
      ...(heldBy ? { heldBy } : {}),
      col: x.col,
      span: x.span === 2 ? 2 : 1,
    });
  }
  rows.forEach((r) => r.cells.sort((a, b) => a.col - b.col));
  return { name: s.roomName, cols: s.cols, rows };
}
