import { OrderView } from '@cinema/api-client';
import { formatLabel, formatTime, PrintTicket, ticketDate, toRating } from '@cinema/ui';
import { DayShow, dayNote } from '../../shared/day-shows';

const MINUTE = 60_000;
const SOON_MINUTES = 60;
const MAX_MONEY_DIGITS = 9;

/** Mức của backend cho mỗi lượt giữ ở quầy. */
export const COUNTER_MAX_SEATS = 20;

/** Đã gửi thu tiền mà không nhận được phản hồi. */
export const UNSURE_TEXT = 'Chưa biết đơn đã ghi nhận hay chưa. Bấm Xác nhận lại để kiểm tra, đừng thu tiền lần hai.';

/** Tờ tiền bấm nhanh ở ô Khách đưa. */
export const QUICK = [100_000, 200_000, 500_000];

export type PosShow = DayShow & { soon: boolean; meta: string };

/** Suất còn bán, giữ thứ tự giờ chiếu; `soon` tính trước khi lọc theo ô tìm. */
export function posShows(shows: DayShow[], nowMs: number, query: string): PosShow[] {
  const open = shows.filter((s) => s.closeMs > nowMs);
  const soonId = open.find((s) => s.startMs > nowMs)?.id;
  const q = plain(query);
  return open
    .filter((s) => !q || plain(s.title).includes(q) || matchesTime(s.time, q))
    .map((s) => ({ ...s, soon: s.id === soonId, meta: `${s.room} · ${metaOf(s, nowMs, s.id === soonId)}` }));
}

function metaOf(s: DayShow, nowMs: number, soon: boolean): string {
  if (s.startMs <= nowMs) return `đã chiếu ${Math.floor((nowMs - s.startMs) / MINUTE)} phút`;
  const left = Math.ceil((s.startMs - nowMs) / MINUTE);
  return withNote(soon && left <= SOON_MINUTES ? `sau ${left} phút` : s.format, s, nowMs);
}

/** Thêm `· ngày mai` cho suất sau 0 giờ. */
export function withNote(text: string, s: DayShow, nowMs: number): string {
  return [text, dayNote(s.startMs, nowMs)].filter(Boolean).join(' · ');
}

const plain = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();

/** "19:4", "19h45": đúng giờ, khớp đầu phút; "194", "930": khớp đầu giờ viết liền. */
function matchesTime(time: string, q: string): boolean {
  const [h, m] = time.split(':');
  const split = /^(\d{1,2})[:h](\d{0,2})$/.exec(q);
  if (split) return +split[1] === +h && m.startsWith(split[2]);
  return /^\d{1,4}$/.test(q) && [h + m, `${+h}${m}`].some((t) => t.startsWith(q));
}

/** Số tiền gõ vào, đơn vị đồng; trống ⇒ null. */
export function parseMoney(text: string): number | null {
  const digits = text.replace(/\D/g, '').slice(0, MAX_MONEY_DIGITS);
  return digits ? Number(digits) : null;
}

export function changeOf(given: number | null, total: number): { ok: boolean; label: 'Tiền thối' | 'Còn thiếu'; amount: number } {
  const change = (given ?? 0) - total;
  const ok = change >= 0;
  return { ok, label: ok ? 'Tiền thối' : 'Còn thiếu', amount: Math.abs(change) };
}

/** Mỗi vé một tờ in 80 mm. */
export function printTickets(o: OrderView, ctx: { tenant: string; address: string | null; printedAt: Date }): PrintTicket[] {
  const s = o.showtime;
  return o.tickets.map((t) => {
    const code = t.code ?? o.code;
    return {
      cinema: ctx.tenant,
      cluster: s.cinemaName,
      address: ctx.address,
      movie: s.movieTitle,
      rating: s.ageRating ? toRating(s.ageRating) : undefined,
      format: s.format ? formatLabel(s.format, s.language ?? '') : undefined,
      room: s.roomName,
      seats: [t.seatLabel],
      date: ticketDate(s.startsAt),
      time: formatTime(new Date(s.startsAt)),
      total: o.seats.find((x) => x.label === t.seatLabel)?.price ?? 0,
      code,
      qrValue: t.qr ?? code,
      printedAt: formatTime(ctx.printedAt),
    };
  });
}
