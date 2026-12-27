import { MovieView, ShowtimeInput, ShowtimeView } from '@cinema/api-client';
import { copyNotices, findOverlap, nextFreeStart, openNotices, openReason, parseStart, pickShow, roomRows, sameShow, savedNotice, seatTypes, sellable, toTimeline } from './schedule.model';
import { at, EVE, MOVIES, ROOMS, show, withSeats } from './schedule.fixture';

const MIN = 60_000;

describe('schedule.model', () => {
  it('đổi suất sang khối trên lịch', () => {
    const list = [
      show('a', '09:00', 1, 2, { status: 'ON_SALE' }),
      show('b', '22:30', 2, 1),
      show('c', '12:00', 1, 3, { status: 'CLOSED', format: '3D' }),
      show('d', '15:00', 2, 4, { status: 'CANCELLED' }),
    ];
    expect(toTimeline(list, MOVIES, at('00:00'))).toEqual([
      { id: 'a', roomId: 'r1', title: 'Mùa Hè Ở Phố Cũ', start: 540, duration: 105, color: 2, status: 'on_sale', format: '2D' },
      { id: 'b', roomId: 'r2', title: 'Hành Tinh Cuối Cùng', start: 1350, duration: 128, color: 1, status: 'draft', format: '2D' },
      { id: 'c', roomId: 'r1', title: 'Bóng Đêm Thứ Bảy', start: 720, duration: 98, color: 3, status: 'closed', format: '3D' },
      { id: 'd', roomId: 'r2', title: 'Biệt Đội Mèo Mây', start: 900, duration: 92, color: 4, status: 'cancelled', format: '2D' },
    ]);
  });

  it('màu quay vòng sau 6 phim; phim chưa có trong danh sách vẫn có màu', () => {
    const movies = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'm1'].map((id) => ({ ...MOVIES[0], id }));
    const colors = (id: string) => toTimeline([show('a', '09:00', 1, 1, { movieId: id })], movies, at('00:00'))[0].color;
    expect([colors('x6'), colors('m1')]).toEqual([6, 1]);
    expect([1, 2, 3, 4, 5, 6]).toContain(colors('lạ'));
  });

  it('chỉ suất đang bán của phim đã ngừng chiếu mới có dấu chỉ bán ở quầy', () => {
    const marked = (status: string, movie: MovieView['status']) => toTimeline([show('a', '09:00', 1, 2, { status })], [MOVIES[0], { ...MOVIES[1], status: movie }], at('00:00'))[0].counterOnly;
    expect(marked('ON_SALE', 'STOPPED')).toBe(true);
    expect([...['DRAFT', 'CLOSED', 'CANCELLED'].map((s) => marked(s, 'STOPPED')), marked('ON_SALE', 'NOW_SHOWING'), marked('ON_SALE', 'COMING_SOON')].filter(Boolean)).toEqual([]);
    // phim khác ngừng chiếu, hoặc phim chưa có trong danh sách
    const others = MOVIES.filter((m) => m.id !== 'm2').map((m) => ({ ...m, status: 'STOPPED' as const }));
    expect(toTimeline([show('a', '09:00', 1, 2, { status: 'ON_SALE' })], others, at('00:00'))[0].counterOnly).toBeFalsy();
  });

  it('phòng chỉ đếm ghế không hỏng', () => {
    expect(roomRows(ROOMS)).toEqual([
      { id: 'r1', name: 'Phòng 1', sub: '2 ghế' },
      { id: 'r2', name: 'Phòng 2', sub: '2 ghế' },
    ]);
  });

  describe('findOverlap', () => {
    const list = [show('b', '20:00', 1, 3), show('a', '18:00', 1, 4)];

    it('chạm mép không trùng', () => {
      // 20:00 dài 98 phút, dọn xong 21:53
      expect(findOverlap(list, 'r1', at('21:53'), at('23:40'))).toBeUndefined();
      expect(findOverlap(list, 'r1', at('21:52'), at('23:40'))?.id).toBe('b');
      expect(findOverlap(list, 'r1', at('16:00'), at('18:00'))).toBeUndefined();
    });

    it('trả suất vướng sớm nhất; phòng khác và chính suất đang sửa không tính', () => {
      expect(findOverlap(list, 'r1', at('19:00'), at('21:00'))?.id).toBe('a');
      expect(findOverlap(list, 'r1', at('19:00'), at('21:00'), 'a')?.id).toBe('b');
      expect(findOverlap(list, 'r2', at('19:00'), at('21:00'))).toBeUndefined();
    });

    it('trùng với suất tối hôm trước', () => {
      const eve = show('e', '22:30', 1, 1, { day: EVE });
      expect(findOverlap([eve], 'r1', at('00:15'), at('02:00'))?.id).toBe('e');
      expect(findOverlap([eve], 'r1', at('00:53'), at('02:00'))).toBeUndefined();
    });

    it('suất hủy không tính trùng', () => {
      expect(findOverlap([show('x', '20:00', 1, 3, { status: 'CANCELLED' })], 'r1', at('20:00'), at('21:00'))).toBeUndefined();
    });
  });

  it('nextFreeStart: làm tròn lên 15 phút, nhảy qua suất sát sau', () => {
    const list = [show('a', '20:00', 1, 3)];
    const free = (l: typeof list, from: string, length: number, except?: string) => nextFreeStart(l, 'r1', at(from), length * MIN, except);
    expect(free(list, '21:45', 107)).toBe(at('22:00'));
    // 19:00 dài 128 phút, dọn xong 21:23
    expect(free([show('b', '19:00', 1, 1)], '20:30', 113)).toBe(at('21:30'));
    // 22:00 + 107 phút đè lên suất 22:30, dọn xong 00:53 hôm sau
    expect(free([...list, show('c', '22:30', 1, 1)], '21:45', 107)).toBe(at('00:00') + 25 * 60 * MIN);
    expect(free(list, '09:01', 107)).toBe(at('09:15'));
    expect(free(list, '20:00', 107, 'a')).toBe(at('20:00'));
  });

  it('sellable: chỉ suất nháp chưa tới giờ đóng bán', () => {
    const s = show('a', '20:00', 1, 3);
    expect([sellable(s, at('20:14')), sellable(s, at('20:15')), sellable({ ...s, status: 'ON_SALE' }, at('19:00')), sellable({ ...s, salesCloseAt: null }, at('19:00'))]).toEqual([
      true, false, false, false,
    ]);
  });

  describe('pickShow', () => {
    const now = at('10:00');
    const draft = show('a', '20:00', 1, 3);
    const none: ReadonlySet<string> = new Set();
    const some: ReadonlySet<string> = new Set(['z']);

    it('bấm thường khi chưa chọn gì thì mở chi tiết', () => {
      expect(pickShow(none, draft, false, now)).toEqual({ selected: none, open: 'a' });
    });

    it('Shift + bấm thì chọn, bấm lại thì bỏ', () => {
      expect(pickShow(none, draft, true, now)).toEqual({ selected: new Set(['a']) });
      expect(pickShow(new Set(['a', 'z']), draft, true, now)).toEqual({ selected: some });
    });

    it('đã chọn suất khác thì bấm thường cũng là chọn', () => {
      expect(pickShow(some, draft, false, now)).toEqual({ selected: new Set(['z', 'a']) });
      expect([...some]).toEqual(['z']);
    });

    it('suất đang bán, suất nháp đã qua giờ: không chọn được, mở chi tiết và giữ lựa chọn', () => {
      const onSale = pickShow(some, { ...draft, status: 'ON_SALE' }, true, now);
      expect(onSale).toEqual({ selected: some, open: 'a' });
      expect(onSale.selected).toBe(some);
      expect(pickShow(some, draft, true, at('20:15'))).toEqual({ selected: some, open: 'a' });
    });
  });

  it('openReason', () => {
    const codes = ['PRICE_MISSING', 'SYNC_FAILED', 'SHOWTIME_NOT_DRAFT', 'NOT_FOUND', 'FORBIDDEN', 'HAS_TICKETS', 'TENANT_LOCKED', 'LẠ'];
    expect(codes.map(openReason)).toEqual([
      'chưa đặt giá ghế',
      'hệ thống đặt vé chưa nhận, thử lại sau',
      'suất đã hủy',
      'suất không còn',
      'không có quyền ở cụm này',
      'đã có khách giữ hoặc mua ghế',
      'rạp đang bị khóa, bạn liên hệ chủ nền tảng nhé',
      'lỗi LẠ',
    ]);
  });

  it('openNotices: phần được, phần lỗi kèm lý do, phần chưa rõ', () => {
    const [a, b, c] = [show('a', '16:15', 1, 4), show('b', '18:30', 1, 2), show('c', '20:45', 1, 3)];
    const ok = (id: string) => ({ id, ok: true, code: null });
    const bad = (id: string, code: string) => ({ id, ok: false, code });
    const done = (n: number) => ({ tone: 'success', text: `Đã mở bán ${n} suất. Khách thấy các suất này ngay trên trang bán vé.` });
    expect(openNotices([a, b], [ok('a'), ok('b')], MOVIES)).toEqual([done(2)]);
    expect(openNotices([a, b, c], [ok('a'), bad('b', 'PRICE_MISSING'), bad('c', 'SYNC_FAILED')], MOVIES)).toEqual([
      done(1),
      { tone: 'danger', lead: 'Chưa mở bán được 2 suất:', text: '18:30 Mùa Hè Ở Phố Cũ (chưa đặt giá ghế), 20:45 Bóng Đêm Thứ Bảy (hệ thống đặt vé chưa nhận, thử lại sau)', unpriced: true },
    ]);
    expect(openNotices([a], [bad('a', 'SYNC_FAILED')], MOVIES)[0].unpriced).toBeUndefined();
    const unsure = { tone: 'warning', lead: 'Chưa rõ đã mở bán xong chưa.', text: 'Suất nào còn Nháp bên dưới thì bạn mở bán lại nhé.' };
    expect(openNotices([a, b], [ok('a'), bad('b', 'NETWORK')], MOVIES, true)).toEqual([done(1), unsure]);
    expect(openNotices([a], [ok('a')], MOVIES, true)).toEqual([done(1)]);
  });

  it('openNotices: suất của phim đã ngừng chiếu chỉ bán ở quầy', () => {
    const [a, b, c] = [show('a', '16:15', 1, 4), show('b', '18:30', 1, 2), show('c', '20:45', 1, 3)];
    const ok = [a, b, c].map((s) => ({ id: s.id, ok: true, code: null }));
    const movies = (...stopped: ShowtimeView[]) => MOVIES.map((m) => ({ ...m, status: stopped.some((s) => s.movieId === m.id) ? 'STOPPED' : m.status }));
    const said = (sent: ShowtimeView[], m: MovieView[]) => openNotices(sent, ok, m).map((n) => n.text);
    expect(said([a, b, c], movies())).toEqual(['Đã mở bán 3 suất. Khách thấy các suất này ngay trên trang bán vé.']);
    expect(said([a, b, c], movies(b))).toEqual([
      'Đã mở bán 3 suất. Khách thấy các suất này ngay trên trang bán vé, trừ 1 suất của phim đã ngừng chiếu: chỉ bán ở quầy.',
    ]);
    // suất mở lỗi không tính vào phần chỉ bán ở quầy
    const partly = [ok[0], { id: 'b', ok: false, code: 'SYNC_FAILED' }, ok[2]];
    expect(openNotices([a, b, c], partly, movies(b))[0].text).toBe('Đã mở bán 2 suất. Khách thấy các suất này ngay trên trang bán vé.');
    expect(said([a, b], movies(a, b))).toEqual(['Đã mở bán 2 suất. Phim đã ngừng chiếu nên chỉ bán ở quầy, khách không thấy trên trang bán vé.']);
    expect(savedNotice({ show: a, opened: true, openError: null }, movies(a)).text).toBe(
      'Đã mở bán 1 suất. Phim đã ngừng chiếu nên chỉ bán ở quầy, khách không thấy trên trang bán vé.',
    );
  });

  it('copyNotices: số chép được và từng suất bị bỏ', () => {
    const sources = [show('a', '09:00', 1, 1, { day: EVE }), show('b', '20:00', 2, 1, { day: EVE }), show('c', '22:30', 1, 1, { day: EVE })];
    const ok = (id: string) => ({ sourceId: id, newId: `n${id}`, code: null });
    const bad = (id: string, code: string) => ({ sourceId: id, newId: null, code });
    expect(copyNotices(EVE, [ok('a'), ok('b')], sources)).toEqual([{ tone: 'success', text: 'Đã chép 2 suất từ 24/12.' }]);
    expect(copyNotices(EVE, [ok('a'), bad('b', 'SHOWTIME_OVERLAP'), bad('c', 'SHOWTIME_OVERLAP')], sources)).toEqual([
      { tone: 'warning', lead: 'Đã chép 1 suất từ 24/12.', text: 'Bỏ 2 suất vì trùng giờ: 20:00 Phòng 2, 22:30 Phòng 1' },
    ]);
    expect(copyNotices(EVE, [bad('a', 'NOT_FOUND'), bad('b', 'SHOWTIME_OVERLAP')], sources)).toEqual([
      { tone: 'warning', lead: 'Đã chép 0 suất từ 24/12.', text: 'Bỏ 1 suất vì trùng giờ: 20:00 Phòng 2. Không chép được 1 suất: 09:00 Phòng 1 (lỗi NOT_FOUND)' },
    ]);
  });

  it.each([
    ['21:45', '21:45'],
    ['9:05', '09:05'],
    ['2145', '21:45'],
    [' 00:15 ', '00:15'],
    ['23:59', '23:59'],
    ['24:00', null],
    ['12:60', null],
    ['2460', null],
    ['9h', null],
    ['214', null],
    ['21:4', null],
    ['', null],
  ])('parseStart(%j) ⇒ %s', (text, want) => {
    expect(parseStart(text, at('00:00'))).toBe(want && at(want));
  });

  it('seatTypes: loại ghế còn ghế bán được, theo thứ tự Thường, VIP, Đôi', () => {
    expect(seatTypes(withSeats(ROOMS[0], 'COUPLE', 'VIP', 'NORMAL', 'VIP'))).toEqual(['NORMAL', 'VIP', 'COUPLE']);
    const broken = withSeats(ROOMS[0], 'NORMAL', 'VIP');
    broken.layout.seats[1].broken = true;
    expect(seatTypes(broken)).toEqual(['NORMAL']);
    expect(seatTypes(undefined)).toEqual([]);
  });

  it('sameShow: đúng mọi giá trị đã gửi, suất hủy thì không tính', () => {
    const s = show('a', '20:00', 1, 3, { prices: { NORMAL: 75_000, VIP: 95_000, COUPLE: 0 } });
    const sent: ShowtimeInput = { roomId: 'r1', movieId: 'm3', startsAt: s.startsAt, format: '2D', language: 'SUB', prices: { VIP: 95_000 } };
    expect(sameShow(s, sent)).toBe(true);
    const others: Partial<ShowtimeInput>[] = [
      { roomId: 'r2' }, { movieId: 'm1' }, { startsAt: new Date(at('20:05')).toISOString() }, { format: '3D' }, { language: 'DUB' }, { prices: { VIP: 90_000 } },
    ];
    expect(others.map((o) => sameShow(s, { ...sent, ...o }))).toEqual(others.map(() => false));
    expect(sameShow({ ...s, status: 'CANCELLED' }, sent)).toBe(false);
  });

  it('rạp đang tạm ngưng bán online: không nói khách thấy ngay', () => {
    const [a, b] = [show('a', '21:45', 1, 4), show('b', '10:00', 2, 3)];
    const ok = [a, b].map((s) => ({ id: s.id, ok: true, code: null }));
    const stopped = (...shows: ShowtimeView[]) => MOVIES.map((m) => (shows.some((s) => s.movieId === m.id) ? { ...m, status: 'STOPPED' as const } : m));
    const said = (movies: MovieView[]) => openNotices([a, b], ok, movies, false, true)[0].text;
    const PAUSED = 'Đã mở bán 2 suất. Rạp đang tạm ngưng bán online nên khách chưa mua được, quầy bán được ngay.';
    expect(said(MOVIES)).toBe(PAUSED);
    expect(said(stopped(a))).toBe(`${PAUSED} Trong đó 1 suất của phim đã ngừng chiếu: chỉ bán ở quầy.`);
    expect(said(stopped(a, b))).toBe('Đã mở bán 2 suất. Phim đã ngừng chiếu nên chỉ bán ở quầy, khách không thấy trên trang bán vé.');
    expect(savedNotice({ show: a, opened: true, openError: null }, MOVIES, true).text).toContain('Rạp đang tạm ngưng bán online');
  });

  it('savedNotice: lưu nháp, mở bán luôn, lưu được mà chưa mở bán được', () => {
    const s = show('a', '21:45', 1, 4);
    expect(savedNotice({ show: s, opened: false, openError: null }, MOVIES)).toEqual({ tone: 'success', text: 'Đã lưu nháp suất 21:45 Biệt Đội Mèo Mây ở Phòng 1.' });
    expect(savedNotice({ show: s, opened: true, openError: null }, MOVIES)).toEqual({ tone: 'success', text: 'Đã mở bán 1 suất. Khách thấy các suất này ngay trên trang bán vé.' });
    expect(savedNotice({ show: s, opened: false, openError: 'chưa đặt giá ghế' }, MOVIES)).toEqual({ tone: 'warning', lead: 'Đã lưu nháp nhưng chưa mở bán được:', text: 'chưa đặt giá ghế', unpriced: true });
    expect(savedNotice({ show: s, opened: false, openError: 'suất đã hủy' }, MOVIES).unpriced).toBeUndefined();
  });
});
