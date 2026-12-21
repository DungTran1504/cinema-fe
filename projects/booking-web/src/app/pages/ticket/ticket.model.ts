import { OrderView } from '@cinema/api-client';
import { formatDayLabel, formatTime, TicketCardData, toRating, vnDateKey } from '@cinema/ui';
import { formatLabel } from '../../shared/showtimes';

/** Ngày trên vé, giờ VN: "T7 · 12/12/2026" (không đổi thành "Hôm nay"). */
export function ticketDate(iso: string): string {
  const d = new Date(iso);
  return `${formatDayLabel(d).full}/${vnDateKey(d).slice(0, 4)}`;
}

/** Thẻ vé của đơn: gộp 1 mã QR cho cả đơn, hoặc tách mỗi ghế một thẻ (chỉ khi có từ 2 vé). */
export function ticketCards(o: OrderView, cinema: string, split: boolean): TicketCardData[] {
  const s = o.showtime;
  const base: TicketCardData = {
    cinema,
    cluster: s.cinemaName,
    movie: s.movieTitle,
    rating: s.ageRating ? toRating(s.ageRating) : undefined,
    format: s.format ? formatLabel(s.format, s.language ?? '') : undefined,
    room: s.roomName,
    seats: o.seats.map((x) => x.label),
    date: ticketDate(s.startsAt),
    time: formatTime(new Date(s.startsAt)),
    total: o.amount,
    code: o.code,
    qrValue: o.qr ?? undefined,
  };
  const n = o.tickets.length;
  if (!split || n < 2) return [base];
  return o.tickets.map((t, i) => ({
    ...base,
    seats: [t.seatLabel],
    total: o.seats.find((x) => x.label === t.seatLabel)?.price ?? 0,
    qrValue: t.qr ?? undefined,
    page: i + 1,
    pages: n,
  }));
}
