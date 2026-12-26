import { DayRevenue, ReportShowtime, ReportSummary, RoomView, ShowtimeView } from '@cinema/api-client';

/** Số liệu của tong-quan.png: T7 12/12/2026, Mây Xanh Quận 1. */
export const DAY = '2026-12-12';
export const TOMORROW = '2026-12-13';
export const vn = (hm: string, day = DAY) => new Date(`${day}T${hm}:00+07:00`).toISOString();

export const reportShow = (hm: string, movieTitle: string, room: number, sold: number, held: number, total: number, p: Partial<ReportShowtime> = {}): ReportShowtime => ({
  showtimeId: `${hm}-${room}`, movieTitle, roomName: `Phòng ${room}`, startsAt: vn(hm), sold, held, available: total - sold - held, total,
  salesStatus: 'ON_SALE', format: '2D', language: 'SUB', ageRating: 'T13', revenue: sold * 80_000, ...p,
});

export const SHOWS = [
  reportShow('09:30', 'Biệt Đội Mèo Mây', 4, 82, 0, 120, { salesStatus: 'CLOSED', language: 'DUB', ageRating: 'P', revenue: 6_150_000 }),
  reportShow('16:30', 'Hành Tinh Cuối Cùng', 3, 207, 0, 207, { salesStatus: 'CLOSED', revenue: 16_935_000 }),
  reportShow('19:30', 'Hành Tinh Cuối Cùng', 3, 99, 8, 207, { revenue: 8_120_000 }),
];

export const summary = (p: Partial<ReportSummary> = {}): ReportSummary => ({
  revenue: 48_650_000,
  ticketsOnline: 418,
  ticketsCounter: 194,
  showtimes: SHOWS,
  previous: { date: '2026-12-05', revenue: 43_437_500, soldSeats: 67, totalSeats: 100 },
  onSale: 6,
  onSaleNextDay: 12,
  noSeat: { orders: 0, pending: 0, amount: 0, pendingAmount: 0, latestCode: null },
  asOf: '2026-12-12T12:12:00Z',
  ...p,
});

const day = (date: string, online: number, counter: number): DayRevenue => ({ date, online, counter, revenue: online + counter });
export const WEEK = [
  day('2026-12-06', 52_400_000, 18_100_000),
  day('2026-12-07', 21_300_000, 6_200_000),
  day('2026-12-08', 19_800_000, 5_900_000),
  day('2026-12-09', 24_600_000, 7_400_000),
  day('2026-12-10', 26_100_000, 8_800_000),
  day('2026-12-11', 41_700_000, 14_200_000),
  day(DAY, 34_200_000, 14_450_000),
];

export const plannedShow = (id: string, status: string): ShowtimeView => ({
  id, cinemaId: 'c1', roomId: 'r1', roomName: 'Phòng 1', movieId: 'm1', movieTitle: 'Mùa Hè Ở Phố Cũ', startsAt: vn('19:30', TOMORROW),
  endsAt: vn('21:45', TOMORROW), salesCloseAt: null, format: '2D', language: 'SUB', status, prices: {},
});

/** Phòng 1 hàng 12 ghế, các ghế `broken` là ghế hỏng. */
export const room = (name: string, ...broken: string[]): RoomView => ({
  id: name, cinemaId: 'c1', name,
  layout: {
    rows: 1, cols: 12, rowLabels: ['A'],
    seats: ['A1', 'A2', ...broken].map((label, col) => ({ row: 0, col, span: 1, type: 'NORMAL', label, broken: col > 1 })),
  },
  seatCounts: { NORMAL: 2 + broken.length, VIP: 0, COUPLE: 0 },
  version: 0,
  onSaleShows: 0,
});
