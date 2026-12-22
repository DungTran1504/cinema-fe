import { CheckinResult } from '@cinema/api-client';
import { formatDayLabel, formatTime, vnDateKey } from '@cinema/ui';
import { DayShow } from '../../shared/day-shows';

/** Khách được mời quay lại trước giờ chiếu chừng này. */
const EARLY_MS = 15 * 60_000;
const LOST_NOTE = 'Lần quét trước của máy này bị mất mạng, vé có thể vừa được ghi nhận lúc đó.';

export interface GateView {
  ok: boolean;
  main: string;
  /** Chỉ có khi hợp lệ. */
  seat?: string;
  sub: string;
  /** Dòng trong 10 lượt gần nhất. */
  log: string;
}

export interface GateContext {
  now: Date;
  cinemaId: string;
  tenant: string;
  manual: boolean;
  /** Vé có thể đã được ghi nhận ở lần gửi bị mất phản hồi của máy này. */
  lostBefore: boolean;
}

const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(' · ');
const sameDay = (a: Date, b: Date) => vnDateKey(a) === vnDateKey(b);

/** Kết quả soát vé thành lời. Vé rạp khác, QR lạ không kèm dữ liệu nào nên trường nào cũng có thể null. */
export function gateView(r: CheckinResult, c: GateContext): GateView {
  const seats = r.seatLabels.length ? `Ghế ${r.seatLabels.join(', ')}` : '';
  const at = r.startsAt ? new Date(r.startsAt) : null;
  const time = at && formatTime(at);
  const show = at && `suất ${join(time, sameDay(at, c.now) ? '' : formatDayLabel(at).full)}`;
  const bad = (main: string, sub: string, log = main): GateView => ({ ok: false, main, sub, log });

  // Nhập tay không thấy mã thì như vé rạp khác, không phải QR lạ.
  switch (r.result === 'INVALID' && c.manual ? 'WRONG_TENANT' : r.result) {
    case 'VALID': {
      const people = `${r.guests} khách`;
      return { ok: true, main: join(r.roomName, time), seat: seats, sub: join(r.movieTitle, people), log: join(seats, r.roomName, r.guests > 1 ? people : '') };
    }
    case 'ALREADY_USED': {
      const used = r.usedAt ? new Date(r.usedAt) : null;
      const main = used ? join(`Vé đã dùng lúc ${formatTime(used)}`, sameDay(used, c.now) ? '' : formatDayLabel(used).day) : 'Vé đã dùng';
      const sub = join(seats, r.roomName, show);
      return bad(main, c.lostBefore ? `${sub}. ${LOST_NOTE}` : sub, join(main, seats));
    }
    case 'WRONG_SHOWTIME': {
      const ticket = join(r.movieTitle, r.roomName, seats);
      if (r.cinemaId !== c.cinemaId) return bad(r.cinemaName ? `Sai cụm rạp — vé ở ${r.cinemaName}` : 'Sai cụm rạp', join(ticket, show));
      const back = at && new Date(at.getTime() - EARLY_MS);
      const invite = back && back > c.now && sameDay(back, c.now) ? `. Mời khách quay lại lúc ${formatTime(back)}.` : '';
      return bad(show ? `Sai suất chiếu — vé ${show}` : 'Sai suất chiếu', ticket + invite);
    }
    case 'VOID':
      return bad('Vé đã bị hủy', r.orderCode ? `Đơn ${r.orderCode} đã hủy.` : '');
    case 'INVALID':
      return bad('Mã QR không phải vé xem phim', 'Mời khách mở mã QR trên vé đã mua.');
    case 'WRONG_TENANT':
      return bad('Vé không thuộc rạp này', `Mã vé không có trong hệ thống của ${c.tenant}.`);
  }
}

/** Suất chưa hết phim có giờ chiếu gần lúc này nhất, cách đều thì lấy suất sắp chiếu; hết suất thì 'all'. */
export function defaultShow(shows: DayShow[], nowMs: number): string {
  const gap = (s: DayShow) => Math.abs(s.startMs - nowMs);
  const open = shows.filter((s) => s.endMs > nowMs).sort((a, b) => gap(a) - gap(b) || b.startMs - a.startMs);
  return open[0]?.id ?? 'all';
}
