import { convertToParamMap, Params } from '@angular/router';
import { OrderStatus } from '@cinema/api-client';
import { STATUSES } from '@cinema/ui';
import { counterOrder, detail, event, order, showtime, SHOWS, uid, vnTime } from './orders.fixture';
import {
  CHANNEL_OPTIONS, createdText, dayText, orderBadge, OrderFilter, orderSteps, parseFilter, phoneText, seatsText, showLabel, showNote, showOptions, showsDay, STATUS_OPTIONS, toQuery,
} from './orders.model';

const TODAY = '2026-12-12';
const NONE: OrderFilter = { ngay: '', suat: '', kenh: '', tt: '', tim: '', trang: 1, don: '' };
const parse = (p: Params) => parseFilter(convertToParamMap(p));
const query = (p: Params, today = TODAY) => toQuery(parse(p), 'c1', today);
const DAY = { cinemaId: 'c1', from: TODAY, to: TODAY, page: 0, size: 20 };

describe('parseFilter', () => {
  it('địa chỉ trống là hôm nay, trang 1, không lọc', () => {
    expect(parse({})).toEqual(NONE);
  });

  it('đọc đủ từng khóa', () => {
    const all = { ngay: '2026-12-01', suat: uid(900), kenh: 'quay', tt: 'da-hoan', tim: 'ABCD2345', trang: '3', don: uid(1) };
    expect(parse(all)).toEqual({ ...all, trang: 3 });
    expect(['hom-qua', '7-ngay', 'moi-ngay', '2026-02-28'].map((ngay) => parse({ ngay }).ngay)).toEqual(['hom-qua', '7-ngay', 'moi-ngay', '2026-02-28']);
    expect(['online', 'quay'].map((kenh) => parse({ kenh }).kenh)).toEqual(['online', 'quay']);
    const tt = ['cho-thanh-toan', 'da-thanh-toan', 'het-han', 'da-huy', 'dang-hoan', 'da-hoan', 'khong-giu-duoc-ghe'];
    expect(tt.map((v) => parse({ tt: v }).tt)).toEqual(tt);
  });

  it.each<[string, Params]>([
    ['ngày không có thật', { ngay: '2026-02-30' }],
    ['ngày sai dạng', { ngay: '12/12/2026' }],
    ['ngày lạ', { ngay: 'hom-kia' }],
    ['suất không phải mã', { suat: 'abc' }],
    ['kênh lạ', { kenh: 'ONLINE' }],
    ['trạng thái lạ', { tt: 'PAID' }],
    ['trạng thái trùng tên thuộc tính có sẵn', { tt: 'constructor' }],
    ['trang 0', { trang: '0' }],
    ['trang âm', { trang: '-2' }],
    ['trang lẻ', { trang: '1.5' }],
    ['trang là chữ', { trang: 'cuoi' }],
    ['trang quá lớn', { trang: '99999999999' }],
    ['đơn không phải mã', { don: 'abc' }],
    ['tìm toàn khoảng trắng', { tim: '   ' }],
  ])('%s thì về mặc định', (_, p) => {
    expect(parse(p)).toEqual(NONE);
  });

  it('chữ tìm bỏ khoảng trắng hai đầu, cắt bớt khi quá dài', () => {
    expect(parse({ tim: '  0912 345 678 ' }).tim).toBe('0912 345 678');
    expect(parse({ tim: 'x'.repeat(500) }).tim).toHaveLength(60);
  });
});

describe('toQuery', () => {
  it('khoảng ngày theo hôm nay', () => {
    expect(query({})).toEqual(DAY);
    expect(query({ ngay: 'hom-qua' })).toEqual({ ...DAY, from: '2026-12-11', to: '2026-12-11' });
    expect(query({ ngay: '7-ngay' })).toEqual({ ...DAY, from: '2026-12-06', to: TODAY });
    expect(query({ ngay: 'moi-ngay' })).toEqual({ cinemaId: 'c1', page: 0, size: 20 });
    expect(query({ ngay: '2026-11-30' })).toEqual({ ...DAY, from: '2026-11-30', to: '2026-11-30' });
    // qua năm mới
    expect(query({ ngay: '7-ngay' }, '2027-01-02')).toEqual({ ...DAY, from: '2026-12-27', to: '2027-01-02' });
  });

  it('kênh, trạng thái, trang (server đếm từ 0)', () => {
    expect(query({ kenh: 'online', trang: '3' })).toEqual({ ...DAY, channel: 'ONLINE', page: 2 });
    expect(query({ kenh: 'quay' })).toEqual({ ...DAY, channel: 'COUNTER' });
    const by = (tt: string) => {
      const { status, noSeat } = query({ tt });
      return { status, noSeat };
    };
    expect(by('cho-thanh-toan')).toEqual({ status: ['PENDING_PAYMENT'] });
    expect(by('da-thanh-toan')).toEqual({ status: ['PAID'] });
    expect(by('het-han')).toEqual({ status: ['EXPIRED'] });
    expect(by('da-huy')).toEqual({ status: ['CANCELLED'] });
    expect(by('dang-hoan')).toEqual({ status: ['PAID_NO_SEAT', 'REFUND_PENDING'] });
    expect(by('da-hoan')).toEqual({ status: ['REFUNDED'], noSeat: false });
    expect(by('khong-giu-duoc-ghe')).toEqual({ noSeat: true });
  });

  it('có suất thì bỏ ngày', () => {
    expect(query({ suat: uid(900), ngay: 'hom-qua', kenh: 'quay' })).toEqual({ cinemaId: 'c1', showtimeId: uid(900), channel: 'COUNTER', page: 0, size: 20 });
  });

  it('đang tìm thì chỉ gửi chữ tìm và trang', () => {
    expect(query({ tim: 'ABCD2345', ngay: 'hom-qua', suat: uid(900), kenh: 'quay', tt: 'da-huy', trang: '2' })).toEqual({ q: 'ABCD2345', page: 1, size: 20 });
  });
});

describe('chữ của bộ lọc', () => {
  it('chip Trạng thái, Kênh đủ mục, đúng thứ tự', () => {
    expect(STATUS_OPTIONS.map((o) => o.label)).toEqual([
      'Tất cả', 'Chờ thanh toán', 'Đã thanh toán', 'Hết hạn', 'Đã hủy', 'Đang hoàn tiền', 'Đã hoàn tiền', 'Không giữ được ghế',
    ]);
    expect(CHANNEL_OPTIONS.map((o) => [o.value, o.label])).toEqual([['', 'Online, Tại quầy'], ['online', 'Online'], ['quay', 'Tại quầy']]);
  });

  it('ngày trong câu phụ', () => {
    expect(['', 'hom-qua', '7-ngay', 'moi-ngay', '2026-12-05'].map(dayText)).toEqual(['hôm nay', 'hôm qua', '7 ngày qua', 'mọi ngày', 'ngày 05/12/2026']);
  });

  it('chip Suất: suất của ngày đang lọc, khoảng nhiều ngày thì của hôm nay', () => {
    expect(['', 'hom-qua', '7-ngay', 'moi-ngay', '2026-12-05'].map((d) => showsDay(d, TODAY))).toEqual([TODAY, '2026-12-11', TODAY, TODAY, '2026-12-05']);
  });

  it('chip Suất theo giờ, bỏ suất đã hủy; cùng giờ thì theo phòng', () => {
    const more = [...SHOWS, showtime(uid(903), '19:30', { roomName: 'Phòng 10' }), showtime(uid(904), '19:30', { roomName: 'Phòng 2' })];
    expect(showOptions(more).map((o) => o.label)).toEqual([
      '19:30 Hành Tinh Cuối Cùng · Phòng 2', '19:30 Hành Tinh Cuối Cùng · Phòng 3', '19:30 Hành Tinh Cuối Cùng · Phòng 10', '21:45 Mùa Hè Ở Phố Cũ · Phòng 1',
    ]);
    expect(showOptions(SHOWS)[0].value).toBe(uid(900));
    expect(showLabel(SHOWS[1])).toBe('19:30 Hành Tinh Cuối Cùng · Phòng 3');
  });
});

describe('một dòng đơn', () => {
  it('orderBadge: đơn không giữ được ghế khác đơn rạp hủy', () => {
    const badge = (status: OrderStatus, paidAt: string | null = null) => orderBadge(order(1, { status, paidAt }));
    expect(badge('PAID_NO_SEAT')).toBe('refund_pending');
    expect(badge('REFUND_PENDING', vnTime('19:05'))).toBe('refund_pending');
    expect(badge('REFUNDED', vnTime('19:05'))).toBe('refunded');
    expect(badge('REFUNDED')).toBe('paid_no_seat');
    const rest: OrderStatus[] = ['PENDING_PAYMENT', 'PAID', 'EXPIRED', 'CANCELLED'];
    expect(rest.map((s) => STATUSES[badge(s)][2])).toEqual(['Chờ thanh toán', 'Đã thanh toán', 'Hết hạn', 'Đã hủy']);
  });

  it('phoneText', () => {
    expect(['0912345678', '0912 345 678', '0912.345.678', '+84912345678', '84 912 345 678'].map(phoneText)).toEqual(Array(5).fill('0912 345 678'));
    expect(['', '113', '02838221234', '+1 202 555 0143'].map(phoneText)).toEqual(['', '113', '02838221234', '+1 202 555 0143']);
  });

  it('ghế theo thứ tự, ghế đôi ghi rõ', () => {
    expect(seatsText(order(1, {}, ['F10', 'F9', 'L4*']))).toBe('F9, F10, L4 (đôi)');
    expect(seatsText(order(1, {}, ['E6']))).toBe('E6');
  });

  it('giờ tạo: khác hôm nay thì kèm ngày, khác năm thì kèm năm; theo giờ Việt Nam', () => {
    const at = (createdAt: string) => createdText(order(1, { createdAt }), TODAY);
    expect([at(vnTime('19:04')), at(vnTime('00:05')), at(vnTime('23:59', '2026-12-11')), at(vnTime('08:00', '2025-12-12'))]).toEqual([
      'lúc 19:04', 'lúc 00:05', 'lúc 23:59, 11/12', 'lúc 08:00, 12/12/2025',
    ]);
  });

  it('dưới tên phim: ngày khi suất không chiếu hôm nay, tên cụm khi đơn ở cụm khác', () => {
    const other = { cinemaId: 'c2', showtime: { cinemaName: 'Mây Xanh Thủ Đức' } };
    expect(showNote(order(1), 'c1', TODAY)).toBe('');
    expect(showNote(counterOrder(1, { showtime: { startsAt: vnTime('00:15', '2026-12-13') } }), 'c1', TODAY)).toBe('CN · 13/12');
    expect(showNote(order(1, other), 'c1', TODAY)).toBe('Mây Xanh Thủ Đức');
    expect(showNote(order(1, { ...other, showtime: { ...other.showtime, startsAt: vnTime('19:30', '2025-12-12') } }), 'c1', TODAY)).toBe('T6 · 12/12/2025 · Mây Xanh Thủ Đức');
  });
});

describe('orderSteps', () => {
  const steps = (o: ReturnType<typeof order>, ...events: ReturnType<typeof event>[]) => orderSteps({ order: o, events });

  it('đơn online đủ hai bước: giờ kèm giây theo giờ Việt Nam, ghế theo thứ tự', () => {
    expect(orderSteps(detail(order(1, {}, ['F10', 'F8', 'L4*'])))).toEqual([
      { title: 'Tạo đơn, giữ ghế F8, F10, L4', time: '19:04:11', note: '', kind: '', icon: 'armchair' },
      { title: 'Đã thanh toán, phát vé', time: '19:05:41', note: '', kind: 'ok', icon: 'check' },
    ]);
  });

  it('đơn quầy: PAID là thu tiền tại quầy', () => {
    expect(orderSteps(detail(counterOrder(2))).map((s) => [s.title, s.kind, s.icon])).toEqual([['Thu tiền tại quầy, phát vé', 'ok', 'check']]);
  });

  it.each<[OrderStatus, string, string, string]>([
    ['EXPIRED', 'Hết hạn thanh toán, nhả ghế', '', 'hourglass'],
    ['CANCELLED', 'Đơn bị hủy trước khi thanh toán', '', 'circle-x'],
    ['PAID_NO_SEAT', 'Đã trả tiền nhưng ghế không còn', 'bad', 'triangle-alert'],
    ['REFUND_PENDING', 'Hủy vé, đang hoàn tiền', 'brand', 'rotate-ccw'],
    ['REFUNDED', 'Đã hoàn tiền', 'ok', 'check'],
  ])('%s', (status, title, kind, icon) => {
    expect(steps(order(1), event(status, '19:06:00', 'Lâm Hà · Khách đổi suất'))).toEqual([{ title, time: '19:06:00', note: 'Lâm Hà · Khách đổi suất', kind, icon }]);
  });

  it.each<[OrderStatus, string, string]>([
    ['PENDING_PAYMENT', 'Tạo đơn, chờ thanh toán', ''],
    ['PAID', 'Đã thanh toán', ''],
    ['EXPIRED', 'Hết hạn thanh toán', ''],
    ['PAID_NO_SEAT', 'Đã thanh toán nhưng ghế đã bị lấy', ''],
    ['REFUNDED', 'Đã hoàn tiền tự động', 'Tự động'],
    ['REFUNDED', 'Đã hoàn tiền qua cổng thanh toán', 'Qua cổng thanh toán'],
    // lý do thì giữ
    ['CANCELLED', 'Thanh toán thất bại', 'Thanh toán thất bại'],
    ['CANCELLED', 'Khách hủy đơn để đổi ghế', 'Khách hủy đơn để đổi ghế'],
    ['REFUNDED', 'Lâm Hà · Đã thanh toán', 'Lâm Hà · Đã thanh toán'],
  ])('%s, server ghi "%s": dòng dưới chỉ còn "%s"', (status, note, want) => {
    expect(steps(order(1), event(status, '19:06:00', note))[0].note).toBe(want);
  });

  it('khác ngày tạo đơn thì thêm ngày, khác năm thì thêm năm; không có ghi chú thì để trống', () => {
    const o = order(1, { createdAt: vnTime('23:58', '2026-12-31') });
    const list = steps(o, event('PENDING_PAYMENT', '23:58:09', null, '2026-12-31'), event('PAID', '00:00:05', null, '2027-01-01'));
    expect(list.map((s) => [s.time, s.note])).toEqual([['23:58:09', ''], ['00:00:05, 01/01/2027', '']]);
    expect(steps(order(1), event('REFUNDED', '08:00:00', null, '2026-12-13'))[0].time).toBe('08:00:00, 13/12');
  });

  it('nhiều vòng tạo đơn, trạng thái lạ: vẫn đủ dòng, đúng thứ tự', () => {
    const list = steps(order(1), event('PENDING_PAYMENT', '19:04:11'), event('CANCELLED', '19:04:40'), event('PENDING_PAYMENT', '19:05:00'), event('ON_HOLD' as OrderStatus, '19:06:00', 'ghi chú'));
    expect(list.map((s) => s.title)).toEqual(['Tạo đơn, giữ ghế F7, F8', 'Đơn bị hủy trước khi thanh toán', 'Tạo đơn, giữ ghế F7, F8', 'ON_HOLD']);
    expect(list[3]).toEqual({ title: 'ON_HOLD', time: '19:06:00', note: 'ghi chú', kind: '', icon: 'info' });
    expect(steps(order(1), event('constructor' as OrderStatus, '19:06:00'))[0].title).toBe('constructor');
    expect(steps(order(1))).toEqual([]);
  });
});
