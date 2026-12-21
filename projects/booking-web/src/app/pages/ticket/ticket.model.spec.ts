import { legacyOrder, paidOrder } from './ticket.fixture';
import { ticketCards, ticketDate } from './ticket.model';

describe('ticketDate', () => {
  it('giờ VN, luôn thứ viết tắt', () => {
    expect(ticketDate('2026-12-12T12:30:00Z')).toBe('T7 · 12/12/2026');
    expect(ticketDate('2026-12-12T17:15:00Z')).toBe('CN · 13/12/2026');
  });
});

describe('ticketCards', () => {
  it('gộp', () => {
    expect(ticketCards(paidOrder(), 'Rạp Mây Xanh', false)).toEqual([
      {
        cinema: 'Rạp Mây Xanh', cluster: 'Mây Xanh Quận 1', movie: 'Hành Tinh Cuối Cùng', rating: 'T13', format: '2D · Phụ đề', room: 'Phòng 3',
        seats: ['F7', 'F8'], date: 'T7 · 12/12/2026', time: '19:30', total: 190000, code: 'MX-7K3Q9P', qrValue: 'O.x',
      },
    ]);
  });

  it('tách', () => {
    const cards = ticketCards(paidOrder(), 'Rạp Mây Xanh', true);
    expect(cards).toHaveLength(2);
    expect(cards[1]).toMatchObject({ seats: ['F8'], total: 95000, qrValue: 'T.8', page: 2, pages: 2, code: 'MX-7K3Q9P', movie: 'Hành Tinh Cuối Cùng' });
    expect(cards[0]).toMatchObject({ seats: ['F7'], qrValue: 'T.7', page: 1, pages: 2 });
  });

  it('một vé thì không tách', () => {
    const o = paidOrder({ seats: [paidOrder().seats[0]], tickets: [paidOrder().tickets[0]], amount: 95000 });
    const cards = ticketCards(o, 'Rạp Mây Xanh', true);
    expect(cards).toHaveLength(1);
    expect(cards[0].page).toBeUndefined();
    expect(cards[0].qrValue).toBe('O.x');
  });

  it('thiếu snapshot', () => {
    const [c] = ticketCards(legacyOrder(), 'Rạp Mây Xanh', false);
    expect(c.format).toBeUndefined();
    expect(c.rating).toBeUndefined();
  });

  it('đơn chưa có QR thì để trống', () => {
    const [c] = ticketCards(paidOrder({ qr: null }), 'Rạp Mây Xanh', false);
    expect(c.qrValue).toBeUndefined();
  });
});
