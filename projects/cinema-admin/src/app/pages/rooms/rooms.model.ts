import { CinemaView, RoomView } from '@cinema/api-client';

/** Số ghế của phòng theo loại; tổng gồm cả ghế hỏng. Số và chữ không tách dòng. */
export function roomMix({ seatCounts: n, layout }: RoomView): { total: string; mix: string } {
  const broken = layout.seats.filter((s) => s.broken).length;
  const parts: [number, string][] = [[n.NORMAL, 'thường'], [n.VIP, 'VIP'], [n.COUPLE, 'đôi'], [broken, 'hỏng']];
  return { total: `${n.NORMAL + n.VIP + n.COUPLE} ghế`, mix: parts.filter(([count]) => count).map(([count, name]) => `${count}\u00a0${name}`).join(' · ') };
}

/** "Tầng 5, 88 đường Mây Xanh · mở cửa 08:00 – 24:00" */
export function cinemaLine(c: CinemaView): string {
  const [address, hours] = [c.address?.trim(), c.openingHours?.trim()];
  if (!hours) return address ?? '';
  return address ? `${address} · mở cửa ${hours}` : `Mở cửa ${hours}`;
}
