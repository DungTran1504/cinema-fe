import { OrderView } from '@cinema/api-client';
import { printTickets } from './print-tickets';

describe('printTickets', () => {
  const ticket = (id: string, seatLabel: string, code?: string) => ({ id, seatLabel, status: 'VALID', qr: `T.t1.${id}.sig`, code });
  const order = (p: Partial<OrderView> = {}): OrderView => ({
    id: 'o1', code: '9PUUA8UA', status: 'PAID', channel: 'COUNTER', cinemaId: 'c1', amount: 170000, paymentMethod: 'CASH', paymentId: null, payUrl: null,
    paymentExpiresAt: null, createdAt: '2026-12-12T12:13:00Z', paidAt: '2026-12-12T12:13:00Z', customerName: '', phone: '', email: null, qr: 'O.t1.o1.sig',
    showtime: { id: 's1', movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z', format: '2D', language: 'SUB', ageRating: 'T13', posterUrl: null },
    seats: [{ seatId: 'a10', label: 'A10', price: 75000, type: 'NORMAL' }, { seatId: 'g9', label: 'G9', price: 95000, type: 'VIP' }],
    // thứ tự vé khác thứ tự ghế: giá phải theo ghế của vé
    tickets: [ticket('v1', 'G9', '9PUUA8UA-1'), ticket('v2', 'A10', '9PUUA8UA-2')],
    ...p,
  });
  const ctx = { tenant: 'Rạp Mây Xanh', address: 'Quận 1, TP Hồ Chí Minh', printedAt: new Date('2026-12-12T12:13:20Z') };

  it('mỗi vé một tờ, giá theo ghế', () => {
    const base = {
      cinema: 'Rạp Mây Xanh', cluster: 'Mây Xanh Quận 1', address: 'Quận 1, TP Hồ Chí Minh', movie: 'Hành Tinh Cuối Cùng', rating: 'T13', format: '2D · Phụ đề',
      room: 'Phòng 3', date: 'T7 · 12/12/2026', time: '19:30', printedAt: '19:13',
    };
    expect(printTickets(order(), ctx)).toEqual([
      { ...base, seats: ['G9'], total: 95000, code: '9PUUA8UA-1', qrValue: 'T.t1.v1.sig' },
      { ...base, seats: ['A10'], total: 75000, code: '9PUUA8UA-2', qrValue: 'T.t1.v2.sig' },
    ]);
  });

  it('thiếu mã vé thì in mã đơn; thiếu tuổi, định dạng thì để trống', () => {
    const o = order({ tickets: [ticket('v1', 'G9')] });
    o.showtime = { ...o.showtime, format: null, language: null, ageRating: null };
    const [t] = printTickets(o, { ...ctx, address: null });
    expect(t).toMatchObject({ code: '9PUUA8UA', qrValue: 'T.t1.v1.sig', address: null });
    expect([t.rating, t.format]).toEqual([undefined, undefined]);
  });

  it('vé đã hủy không in, vé đã soát vẫn in', () => {
    const [g9, a10] = order().tickets;
    const codes = (...tickets: OrderView['tickets']) => printTickets(order({ tickets }), ctx).map((t) => t.code);
    expect(codes({ ...g9, status: 'VOID' }, a10)).toEqual(['9PUUA8UA-2']);
    expect(codes({ ...g9, status: 'USED' }, a10)).toEqual(['9PUUA8UA-1', '9PUUA8UA-2']);
  });
});
