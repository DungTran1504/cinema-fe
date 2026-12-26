import { PriceType, RoomLayout, RoomSeat } from '@cinema/api-client';

interface Spec {
  rows: number;
  seatsPerRow: number;
  aisleAfter?: number[];
  vip?: { rows: string[]; from: number; to: number };
  coupleRows?: string[];
  broken?: string[];
}

/** Chép từ roomLayout trong scripts/seed-data.mjs. */
function roomLayout({ rows, seatsPerRow, aisleAfter = [], vip, coupleRows = [], broken = [] }: Spec): RoomLayout {
  const colOf = (n: number) => n - 1 + aisleAfter.filter((a) => n > a).length;
  const blocks: [number, number][] = [];
  let start = 1;
  for (const a of [...aisleAfter, seatsPerRow]) {
    blocks.push([start, a]);
    start = a + 1;
  }
  const rowLabels = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.slice(0, rows)];
  const seats: RoomSeat[] = [];
  rowLabels.forEach((label, row) => {
    const seat = (number: number, type: PriceType, col: number, span: number) =>
      seats.push({ row, col, span, type, label: label + number, broken: broken.includes(label + number) });
    if (coupleRows.includes(label)) {
      let num = 1;
      for (const [a, b] of blocks) for (let n = a; n + 1 <= b; n += 2) seat(num++, 'COUPLE', colOf(n), 2);
    } else {
      for (let n = 1; n <= seatsPerRow; n++) {
        const isVip = !!vip && vip.rows.includes(label) && n >= vip.from && n <= vip.to;
        seat(n, isVip ? 'VIP' : 'NORMAL', colOf(n), 1);
      }
    }
  });
  return { rows, cols: seatsPerRow + aisleAfter.length, rowLabels, seats };
}

/** Sơ đồ Phòng 1, 3, 5 của dữ liệu mẫu. */
export const LAYOUTS: Record<'p1' | 'p3' | 'p5', RoomLayout> = {
  p1: roomLayout({ rows: 8, seatsPerRow: 12, coupleRows: ['H'] }),
  p3: roomLayout({
    rows: 12, seatsPerRow: 18, aisleAfter: [4, 14], vip: { rows: ['E', 'F', 'G', 'H'], from: 5, to: 14 }, coupleRows: ['L'], broken: ['B1', 'J18'],
  }),
  p5: roomLayout({ rows: 16, seatsPerRow: 24, aisleAfter: [6, 18], vip: { rows: ['G', 'H', 'I', 'J'], from: 7, to: 18 }, coupleRows: ['P'] }),
};
