import { OrderView } from '@cinema/api-client';
import { DayShow } from '../../shared/day-shows';
import { changeOf, parseMoney, posShows, printTickets, QUICK } from './pos.model';

const vn = (hm: string, sec = '00') => Date.parse(`2026-12-12T${hm}:${sec}+07:00`);
const show = (id: string, time: string, p: Partial<DayShow> = {}): DayShow => ({
  id, cinemaId: 'c1', startMs: vn(time), endMs: vn(time) + 128 * 60_000, closeMs: vn(time) + 15 * 60_000, time, endTime: '', title: 'Hành Tinh Cuối Cùng',
  rating: 'T13', room: 'Phòng 3', format: '2D', language: 'SUB', prices: { standard: 75000, vip: 95000, couple: 180000 }, ...p,
});

describe('posShows', () => {
  const NOW = vn('19:12');
  const shows = [
    show('chieu', '19:07', { title: 'Mùa Hè Ở Phố Cũ', room: 'Phòng 1' }),
    show('sap', '19:30'),
    show('ke', '19:45', { title: 'Bóng Đêm', room: 'Phòng 2', format: '3D' }),
    show('toi', '21:45', { title: 'Đảo Xa' }),
  ];
  const ids = (q: string, now = NOW) => posShows(shows, now, q).map((s) => s.id);

  it('chữ phụ: sắp chiếu, đã chiếu, còn lại', () => {
    expect(posShows(shows, NOW, '').map((s) => [s.id, s.soon, s.meta])).toEqual([
      ['chieu', false, 'Phòng 1 · đã chiếu 5 phút'],
      ['sap', true, 'Phòng 3 · sau 18 phút'],
      ['ke', false, 'Phòng 2 · 3D'],
      ['toi', false, 'Phòng 3 · 2D'],
    ]);
  });

  it('số phút khớp với đồng hồ giờ:phút trên đầu trang', () => {
    const at = (hm: string, sec: string) => posShows(shows, vn(hm, sec), '').map((s) => s.meta);
    expect(at('19:12', '40')[1]).toBe('Phòng 3 · sau 18 phút');
    expect(at('19:12', '40')[0]).toBe('Phòng 1 · đã chiếu 5 phút');
  });

  it('suất gần nhất còn trên 60 phút thì hiện định dạng', () => {
    const [far] = posShows([show('xa', '20:13')], NOW, '');
    expect([far.soon, far.meta]).toEqual([true, 'Phòng 3 · 2D']);
    expect(posShows([show('xa', '20:12')], NOW, '')[0].meta).toBe('Phòng 3 · sau 60 phút');
  });

  it('suất sau 0 giờ ghi rõ ngày mai, qua nửa đêm thì thôi', () => {
    const start = Date.parse('2026-12-13T00:15:00+07:00');
    const khuya = show('khuya', '00:15', { startMs: start, closeMs: start + 15 * 60_000 });
    const meta = (now: number) => posShows([show('toi', '23:50'), khuya], now, '').map((s) => s.meta);
    expect(meta(vn('22:00'))).toEqual(['Phòng 3 · 2D', 'Phòng 3 · 2D · ngày mai']);
    expect(meta(vn('23:55'))).toEqual(['Phòng 3 · đã chiếu 5 phút', 'Phòng 3 · sau 20 phút · ngày mai']);
    expect(meta(Date.parse('2026-12-13T00:00:00+07:00'))).toEqual(['Phòng 3 · đã chiếu 10 phút', 'Phòng 3 · sau 15 phút']);
  });

  it('suất đã đóng bán không còn', () => {
    expect(ids('', vn('19:21'))).toContain('chieu');
    expect(ids('', vn('19:22'))).toEqual(['sap', 'ke', 'toi']);
  });

  it('tìm không dấu', () => {
    expect(ids('hanh tinh')).toEqual(['sap']);
    expect(ids(' BONG  dem ')).toEqual(['ke']);
    expect(ids('dao')).toEqual(['toi']);
    expect(ids('Đảo')).toEqual(['toi']);
    expect(ids('mùa hè'.normalize('NFD'))).toEqual(['chieu']);
    expect(ids('zzz')).toEqual([]);
  });

  it('tìm theo giờ', () => {
    for (const q of ['19:4', '194', '19h45']) expect(ids(q), q).toEqual(['ke']);
    expect(ids('19h')).toEqual(['chieu', 'sap', 'ke']);
    expect(ids('45')).toEqual([]);
  });

  it('tìm theo giờ một chữ số', () => {
    const early = [show('sang', '09:30'), show('chieu', '14:50')];
    const find = (q: string) => posShows(early, vn('08:00'), q).map((s) => s.id);
    expect(find('9:30')).toEqual(['sang']);
    expect(find('930')).toEqual(['sang']);
    expect(find('1:45')).toEqual([]);
  });

  it('tìm phim khác không đổi suất sắp chiếu', () => {
    expect(posShows(shows, NOW, 'bong dem').map((s) => s.soon)).toEqual([false]);
  });
});

describe('tiền', () => {
  it('đọc số tiền gõ vào', () => {
    expect(parseMoney('200.000')).toBe(200000);
    expect(parseMoney('200.000\u00a0₫')).toBe(200000);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('abc')).toBeNull();
    expect(parseMoney('1234567890')).toBe(123456789);
  });

  it('tiền thối, còn thiếu', () => {
    expect(changeOf(200000, 190000)).toEqual({ ok: true, label: 'Tiền thối', amount: 10000 });
    expect(changeOf(190000, 190000)).toEqual({ ok: true, label: 'Tiền thối', amount: 0 });
    expect(changeOf(100000, 190000)).toEqual({ ok: false, label: 'Còn thiếu', amount: 90000 });
    expect(changeOf(null, 190000)).toEqual({ ok: false, label: 'Còn thiếu', amount: 190000 });
  });

  it('tờ tiền bấm nhanh', () => expect(QUICK).toEqual([100000, 200000, 500000]));
});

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
});
