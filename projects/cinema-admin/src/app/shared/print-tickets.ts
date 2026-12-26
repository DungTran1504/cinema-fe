import { OrderView } from '@cinema/api-client';
import { formatLabel, formatTime, PrintTicket, ticketDate, toRating } from '@cinema/ui';

/** Mỗi vé một tờ in 80 mm; vé đã hủy thì bỏ. */
export function printTickets(o: OrderView, ctx: { tenant: string; address: string | null; printedAt: Date }): PrintTicket[] {
  const s = o.showtime;
  return o.tickets.filter((t) => t.status !== 'VOID').map((t) => {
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
