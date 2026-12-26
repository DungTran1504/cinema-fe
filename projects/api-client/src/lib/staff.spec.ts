import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { AuthApi } from './auth.api';
import { CheckinApi } from './checkin.api';
import { CounterApi } from './counter.api';
import { ApiError, mapApiError, networkError } from './errors';
import { MovieInput, RapSettingsInput, RoomInput, StaffInput } from './models';
import { ReportApi } from './report.api';
import { StaffApi } from './staff.api';
import { AUTH_SESSION, staffAuthInterceptor } from './staff-auth';

function setup(token: string | null = 't1') {
  let current = token;
  const session = {
    accessToken: () => current,
    refresh: vi.fn(async () => (current = 't2')),
  };
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([staffAuthInterceptor])), provideHttpClientTesting(), { provide: AUTH_SESSION, useValue: session }],
  });
  return {
    session,
    http: TestBed.inject(HttpClient),
    ctrl: TestBed.inject(HttpTestingController),
    auth: TestBed.inject(AuthApi),
    staff: TestBed.inject(StaffApi),
    counter: TestBed.inject(CounterApi),
    checkin: TestBed.inject(CheckinApi),
    report: TestBed.inject(ReportApi),
  };
}

/** Chờ promise của refresh() chạy xong. */
const settle = () => new Promise((r) => setTimeout(r));
const UNAUTHORIZED = [{ code: 'UNAUTHORIZED', message: 'x', details: {} }, { status: 401, statusText: 'Unauthorized' }] as const;

describe('staffAuthInterceptor', () => {
  it('gắn Bearer, bỏ qua /auth/', () => {
    const { http, ctrl, session } = setup();
    http.get('/api/v1/booking/holds/h1').subscribe();
    expect(ctrl.expectOne('/api/v1/booking/holds/h1').request.headers.get('Authorization')).toBe('Bearer t1');
    http.post('/api/v1/core/auth/refresh', {}).subscribe();
    expect(ctrl.expectOne('/api/v1/core/auth/refresh').request.headers.has('Authorization')).toBe(false);
    http.get('/assets/x.json').subscribe();
    expect(ctrl.expectOne('/assets/x.json').request.headers.has('Authorization')).toBe(false);
    expect(session.refresh).not.toHaveBeenCalled();
  });

  it('chưa có access token thì làm mới trước khi gửi', async () => {
    const { http, ctrl, session } = setup(null);
    let err: HttpErrorResponse | undefined;
    http.get('/api/v1/core/admin/cinemas').subscribe({ error: (e) => (err = e) });
    await settle();
    const r = ctrl.expectOne('/api/v1/core/admin/cinemas');
    expect(r.request.headers.get('Authorization')).toBe('Bearer t2');
    // token vừa làm mới mà vẫn 401 thì không làm mới thêm
    r.flush(...UNAUTHORIZED);
    await settle();
    ctrl.verify();
    expect(err?.status).toBe(401);
    expect(session.refresh).toHaveBeenCalledTimes(1);
  });

  it('401 thì làm mới một lần rồi gửi lại', async () => {
    const { http, ctrl, session } = setup();
    let err: HttpErrorResponse | undefined;
    const body = { holdId: 'h1', paymentMethod: 'CASH' };
    http.post('/api/v1/booking/counter/orders', body).subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/booking/counter/orders').flush(...UNAUTHORIZED);
    await settle();
    expect(session.refresh).toHaveBeenCalledTimes(1);
    const again = ctrl.expectOne('/api/v1/booking/counter/orders');
    expect(again.request.method).toBe('POST');
    expect(again.request.headers.get('Authorization')).toBe('Bearer t2');
    expect(again.request.body).toEqual(body);
    again.flush(...UNAUTHORIZED);
    await settle();
    ctrl.verify();
    expect(err?.status).toBe(401);
    expect(session.refresh).toHaveBeenCalledTimes(1);
  });

  it('nhiều request cùng gặp 401, mỗi request chỉ gửi lại một lần', async () => {
    const { http, ctrl } = setup();
    const got: unknown[] = [];
    http.get('/api/v1/a').subscribe((v) => got.push(v));
    http.get('/api/v1/b').subscribe((v) => got.push(v));
    ctrl.expectOne('/api/v1/a').flush(...UNAUTHORIZED);
    ctrl.expectOne('/api/v1/b').flush(...UNAUTHORIZED);
    await settle();
    ctrl.expectOne('/api/v1/a').flush('A');
    ctrl.expectOne('/api/v1/b').flush('B');
    expect(got).toEqual(['A', 'B']);
  });

  it('lỗi khác 401 không làm mới', async () => {
    const { http, ctrl, session } = setup();
    let err: HttpErrorResponse | undefined;
    http.get('/api/v1/a').subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/a').flush({ code: 'FORBIDDEN', message: 'x' }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(err?.status).toBe(403);
    expect(session.refresh).not.toHaveBeenCalled();
  });

  it('làm mới lỗi mạng thì trả NETWORK', async () => {
    const { http, ctrl, session } = setup();
    session.refresh.mockRejectedValue(networkError());
    let err: unknown;
    http.get('/api/v1/a').pipe(mapApiError()).subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/a').flush(...UNAUTHORIZED);
    await settle();
    ctrl.verify();
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('NETWORK');
  });
});

describe('API cho nhân viên', () => {
  afterEach(() => vi.useRealTimers());

  it('đăng nhập, làm mới, đăng xuất đúng đường dẫn và thân', () => {
    const { auth, ctrl } = setup();
    auth.login('a@b.c', 'pw').subscribe();
    const l = ctrl.expectOne('/api/v1/core/auth/login');
    expect([l.request.method, l.request.body]).toEqual(['POST', { email: 'a@b.c', password: 'pw' }]);
    auth.refresh('r1').subscribe();
    expect(ctrl.expectOne('/api/v1/core/auth/refresh').request.body).toEqual({ refreshToken: 'r1' });
    auth.logout('r1').subscribe();
    expect(ctrl.expectOne('/api/v1/core/auth/logout').request.body).toEqual({ refreshToken: 'r1' });
  });

  it('đăng nhập treo quá 10 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { auth, ctrl } = setup();
    let err: unknown;
    auth.refresh('r1').subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/core/auth/refresh');
    vi.advanceTimersByTime(9_999);
    expect(err).toBeUndefined();
    vi.advanceTimersByTime(2);
    expect((err as ApiError | undefined)?.code).toBe('NETWORK');
  });

  it('danh mục quản trị', () => {
    const { staff, ctrl } = setup();
    staff.cinemas().subscribe();
    ctrl.expectOne('/api/v1/core/admin/cinemas');
    staff.movies().subscribe();
    ctrl.expectOne('/api/v1/core/admin/movies');
    staff.showtimes({ cinemaId: 'c1', date: '2026-12-22' }).subscribe();
    const s = ctrl.expectOne((r) => r.url === '/api/v1/core/admin/showtimes');
    expect(s.request.urlWithParams).toContain('cinemaId=c1&date=2026-12-22');
    staff.rooms('c/1').subscribe();
    ctrl.expectOne('/api/v1/core/admin/cinemas/c%2F1/rooms');
  });

  it('mở bán, chép lịch: đúng đường dẫn và thân', () => {
    const { staff, ctrl } = setup();
    const got: unknown[] = [];
    staff.openShowtimes(['s1', 's2']).subscribe((v) => got.push(v));
    const o = ctrl.expectOne('/api/v1/core/admin/showtimes/open');
    expect([o.request.method, o.request.body]).toEqual(['POST', { ids: ['s1', 's2'] }]);
    const opened = [{ id: 's1', ok: true, code: null }, { id: 's2', ok: false, code: 'PRICE_MISSING' }];
    o.flush(opened);
    staff.copyShowtimes({ cinemaId: 'c1', fromDate: '2026-12-24', toDate: '2026-12-25' }).subscribe((v) => got.push(v));
    const c = ctrl.expectOne('/api/v1/core/admin/showtimes/copy');
    expect([c.request.method, c.request.body]).toEqual(['POST', { cinemaId: 'c1', fromDate: '2026-12-24', toDate: '2026-12-25' }]);
    const copied = [{ sourceId: 's1', newId: 'n1', code: null }];
    c.flush(copied);
    expect(got).toEqual([opened, copied]);
  });

  it('mở bán treo quá 60 giây, chép quá 15 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { staff, ctrl } = setup();
    const codes: string[] = [];
    staff.openShowtimes(['s1']).subscribe({ error: (e: ApiError) => codes.push(`mở ${e.code}`) });
    staff.copyShowtimes({ cinemaId: 'c1', fromDate: '2026-12-24', toDate: '2026-12-25' }).subscribe({ error: (e: ApiError) => codes.push(`chép ${e.code}`) });
    const [o, c] = ['open', 'copy'].map((x) => ctrl.expectOne(`/api/v1/core/admin/showtimes/${x}`));
    vi.advanceTimersByTime(14_999);
    expect(codes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect([codes, c.cancelled]).toEqual([['chép NETWORK'], true]);
    vi.advanceTimersByTime(44_999);
    expect(codes).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect([codes[1], o.cancelled]).toEqual(['mở NETWORK', true]);
  });

  it('bảng giá, tạo, sửa, hủy suất: đúng đường dẫn và thân', () => {
    const { staff, ctrl } = setup();
    const got: unknown[] = [];
    const keep = (v: unknown) => got.push(v);
    const input = { roomId: 'r1', movieId: 'm1', startsAt: '2026-12-25T15:00:00.000Z', format: '2D', language: 'SUB', prices: { NORMAL: 75_000 } } as const;
    staff.prices('c/1').subscribe(keep);
    const p = ctrl.expectOne('/api/v1/core/admin/cinemas/c%2F1/prices');
    expect(p.request.method).toBe('GET');
    p.flush({ NORMAL: 75_000, VIP: 95_000, COUPLE: 0 });
    staff.createShowtime(input).subscribe(keep);
    const c = ctrl.expectOne('/api/v1/core/admin/showtimes');
    expect([c.request.method, c.request.body]).toEqual(['POST', input]);
    c.flush({ id: 's1' });
    staff.updateShowtime('s/1', input).subscribe(keep);
    const u = ctrl.expectOne('/api/v1/core/admin/showtimes/s%2F1');
    expect([u.request.method, u.request.body]).toEqual(['PUT', input]);
    u.flush({ id: 's/1' });
    staff.cancelShowtime('s/1').subscribe(keep);
    const x = ctrl.expectOne('/api/v1/core/admin/showtimes/s%2F1/cancel');
    expect(x.request.method).toBe('POST');
    x.flush({ id: 's/1', status: 'CANCELLED' });
    expect(got).toEqual([{ NORMAL: 75_000, VIP: 95_000, COUPLE: 0 }, { id: 's1' }, { id: 's/1' }, { id: 's/1', status: 'CANCELLED' }]);
  });

  it('bảng giá, tạo, sửa, hủy suất treo quá 15 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { staff, ctrl } = setup();
    const input = { roomId: 'r1', movieId: 'm1', startsAt: '2026-12-25T15:00:00.000Z', format: '2D', language: 'SUB', prices: {} } as const;
    const codes: string[] = [];
    const error = (e: ApiError) => codes.push(e.code);
    staff.prices('c1').subscribe({ error });
    staff.createShowtime(input).subscribe({ error });
    staff.updateShowtime('s1', input).subscribe({ error });
    staff.cancelShowtime('s1').subscribe({ error });
    const all = ctrl.match(() => true);
    vi.advanceTimersByTime(14_999);
    expect(codes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect([codes, all.map((r) => r.cancelled)]).toEqual([Array(4).fill('NETWORK'), Array(4).fill(true)]);
  });

  const CINEMA = { name: 'Thử 6b', address: null, openingHours: '08:00 – 24:00' };
  const ROOM: RoomInput = { name: 'Phòng 6', version: 3, layout: { rows: 1, cols: 1, rowLabels: ['A'], seats: [{ row: 0, col: 0, span: 1, type: 'VIP', label: 'A1', broken: true }] } };
  const MOVIE: MovieInput = {
    title: 'Mùa Hè Ở Phố Cũ', durationMinutes: 115, ageRating: 'P', genres: ['Tâm lý'], language: null, description: null, director: null,
    castNames: null, posterUrl: null, releaseDate: '2026-12-19', status: 'COMING_SOON', version: 2,
  };

  it('cụm, phòng, phim: đúng phương thức, đường dẫn và thân', () => {
    const { staff, ctrl } = setup();
    const calls: [Observable<unknown>, string, string, unknown][] = [
      [staff.createCinema(CINEMA), 'POST', 'cinemas', CINEMA],
      [staff.updateCinema('c/1', CINEMA), 'PUT', 'cinemas/c%2F1', CINEMA],
      [staff.room('r/1'), 'GET', 'rooms/r%2F1', null],
      [staff.createRoom('c/1', ROOM), 'POST', 'cinemas/c%2F1/rooms', ROOM],
      [staff.updateRoom('r/1', ROOM), 'PUT', 'rooms/r%2F1', ROOM],
      [staff.movieStats(), 'GET', 'movies/stats', null],
      [staff.createMovie(MOVIE), 'POST', 'movies', MOVIE],
      [staff.updateMovie('m/1', MOVIE), 'PUT', 'movies/m%2F1', MOVIE],
    ];
    for (const [call, method, path, body] of calls) {
      let got: unknown;
      call.subscribe((v) => (got = v));
      const r = ctrl.expectOne(`/api/v1/core/admin/${path}`);
      expect([r.request.method, r.request.body], path).toEqual([method, body]);
      r.flush({ id: path });
      expect(got).toEqual({ id: path });
    }
  });

  it('tải ảnh: gửi trường file, để trình duyệt tự đặt Content-Type', () => {
    const { staff, ctrl } = setup();
    let got: unknown;
    const file = new File(['x'], 'poster.webp', { type: 'image/webp' });
    staff.uploadMedia(file).subscribe((v) => (got = v));
    const r = ctrl.expectOne('/api/v1/core/admin/media');
    const body = r.request.body as FormData;
    expect([r.request.method, [...body.keys()], (body.get('file') as File).name, (body.get('file') as File).type]).toEqual(['POST', ['file'], 'poster.webp', 'image/webp']);
    // tự đặt thì thiếu boundary, server không đọc được
    expect([r.request.headers.has('Content-Type'), r.request.detectContentTypeHeader()]).toEqual([false, null]);
    r.flush({ id: 'a1', url: '/api/v1/core/public/media/a1' });
    expect(got).toEqual({ id: 'a1', url: '/api/v1/core/public/media/a1' });
  });

  it('cụm, phòng, phim treo quá 15 giây, tải ảnh quá 60 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { staff, ctrl } = setup();
    const codes: string[] = [];
    const error = (e: ApiError) => codes.push(e.code);
    staff.cinemas().subscribe({ error });
    staff.createCinema(CINEMA).subscribe({ error });
    staff.updateCinema('c1', CINEMA).subscribe({ error });
    staff.room('r1').subscribe({ error });
    staff.createRoom('c1', ROOM).subscribe({ error });
    staff.updateRoom('r1', ROOM).subscribe({ error });
    staff.movieStats().subscribe({ error });
    staff.createMovie(MOVIE).subscribe({ error });
    staff.updateMovie('m1', MOVIE).subscribe({ error });
    const all = ctrl.match(() => true);
    expect(all).toHaveLength(9);
    staff.uploadMedia(new Blob(['x'])).subscribe({ error: (e: ApiError) => codes.push(`ảnh ${e.code}`) });
    const media = ctrl.expectOne('/api/v1/core/admin/media');
    vi.advanceTimersByTime(14_999);
    expect(codes).toEqual([]);
    vi.advanceTimersByTime(1);
    expect([codes, all.map((r) => r.cancelled)]).toEqual([Array(9).fill('NETWORK'), Array(9).fill(true)]);
    vi.advanceTimersByTime(44_999);
    expect(codes).toHaveLength(9);
    vi.advanceTimersByTime(1);
    expect([codes[9], media.cancelled]).toEqual(['ảnh NETWORK', true]);
  });

  it('danh sách phim, phòng treo quá 15 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { staff, ctrl } = setup();
    const codes: string[] = [];
    const error = (e: ApiError) => codes.push(e.code);
    staff.movies().subscribe({ error });
    staff.rooms('c1').subscribe({ error });
    const all = ctrl.match(() => true);
    vi.advanceTimersByTime(14_999);
    expect([codes, all.length]).toEqual([[], 2]);
    vi.advanceTimersByTime(1);
    expect([codes, all.map((r) => r.cancelled)]).toEqual([['NETWORK', 'NETWORK'], [true, true]]);
  });

  const MEMBER: StaffInput = { email: 'thu-6c-1@hai-dang.example.com', name: 'Thử 6c Lan', roles: ['CASHIER'], cinemaIds: ['c1'] };
  const SETTINGS: RapSettingsInput = { logoUrl: null, brandColor: '#0F67D2', holdMinutes: 10, maxSeatsPerHold: 8 };

  it('nhân viên, bảng giá, cài đặt: đúng phương thức, đường dẫn và thân', () => {
    const { staff, ctrl } = setup();
    const calls: [Observable<unknown>, string, string, unknown][] = [
      [staff.members(), 'GET', 'staff', null],
      [staff.createMember(MEMBER), 'POST', 'staff', MEMBER],
      [staff.updateMember('u/1', { cinemaIds: [] }), 'PATCH', 'staff/u%2F1', { cinemaIds: [] }],
      [staff.reissuePassword('u/1'), 'POST', 'staff/u%2F1/temp-password', {}],
      [staff.priceBoard('c/1'), 'GET', 'cinemas/c%2F1/price-board', null],
      [staff.savePrices('c/1', { VIP: 95_000 }), 'PUT', 'cinemas/c%2F1/prices', { VIP: 95_000 }],
      [staff.settings(), 'GET', 'settings', null],
      [staff.saveSettings(SETTINGS), 'PUT', 'settings', SETTINGS],
    ];
    for (const [call, method, path, body] of calls) {
      let got: unknown;
      call.subscribe((v) => (got = v));
      const r = ctrl.expectOne(`/api/v1/core/admin/${path}`);
      expect([r.request.method, r.request.body], path).toEqual([method, body]);
      r.flush({ id: path });
      expect(got).toEqual({ id: path });
    }
  });

  it('nhân viên, bảng giá, cài đặt, đổi mật khẩu treo quá 15 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { auth, staff, ctrl } = setup();
    const codes: string[] = [];
    const calls: Observable<unknown>[] = [
      staff.members(), staff.createMember(MEMBER), staff.updateMember('u1', { active: false }), staff.reissuePassword('u1'),
      staff.priceBoard('c1'), staff.savePrices('c1', { VIP: 95_000 }), staff.settings(), staff.saveSettings(SETTINGS), auth.changePassword('cu', 'moi'),
    ];
    for (const c of calls) c.subscribe({ error: (e: ApiError) => codes.push(e.code) });
    const all = ctrl.match(() => true);
    vi.advanceTimersByTime(14_999);
    expect([all.length, codes]).toEqual([9, []]);
    vi.advanceTimersByTime(1);
    expect([codes, all.map((r) => r.cancelled)]).toEqual([Array(9).fill('NETWORK'), Array(9).fill(true)]);
  });

  it('đổi mật khẩu có Bearer, token hết hạn thì làm mới rồi gửi lại', async () => {
    const { auth, ctrl } = setup();
    let got: unknown;
    auth.changePassword('cu', 'moi').subscribe((v) => (got = v));
    const url = '/api/v1/core/me/password';
    const r = ctrl.expectOne(url);
    expect([r.request.method, r.request.body, r.request.headers.get('Authorization')]).toEqual(['POST', { currentPassword: 'cu', newPassword: 'moi' }, 'Bearer t1']);
    r.flush(...UNAUTHORIZED);
    await settle();
    const again = ctrl.expectOne(url);
    expect(again.request.headers.get('Authorization')).toBe('Bearer t2');
    again.flush({ accessToken: 'a3' });
    expect(got).toEqual({ accessToken: 'a3' });
  });

  it('báo cáo ngày và doanh thu 7 ngày; lỗi thành ApiError', () => {
    const { report, ctrl } = setup();
    let err: unknown;
    report.summary('c1', '2026-12-22').subscribe({ error: (e) => (err = e) });
    const s = ctrl.expectOne((r) => r.url === '/api/v1/booking/admin/reports/summary');
    expect([s.request.method, s.request.params.get('cinemaId'), s.request.params.get('date')]).toEqual(['GET', 'c1', '2026-12-22']);
    s.flush({ code: 'FORBIDDEN', message: 'Không có quyền ở cụm rạp này', details: {} }, { status: 403, statusText: 'Forbidden' });
    expect(err).toBeInstanceOf(ApiError);
    report.revenue7d('c1').subscribe({ error: (e) => (err = e) });
    const w = ctrl.expectOne((r) => r.url === '/api/v1/booking/admin/reports/revenue-7d');
    expect(w.request.urlWithParams).toBe('/api/v1/booking/admin/reports/revenue-7d?cinemaId=c1');
    w.error(new ProgressEvent('error'));
    expect((err as ApiError).code).toBe('NETWORK');
  });

  it('giữ ghế quầy không có X-Hold-Token', () => {
    const { counter, ctrl } = setup();
    const check = (method: string, url: string) => {
      const r = ctrl.expectOne((q) => q.method === method && q.url === url);
      expect(r.request.headers.has('X-Hold-Token')).toBe(false);
      return r.request;
    };
    counter.createHold('s1', ['x'], 'h1').subscribe();
    expect(check('POST', '/api/v1/booking/holds').body).toEqual({ showtimeId: 's1', seatIds: ['x'], holdId: 'h1' });
    counter.addSeats('h/1', ['y']).subscribe();
    expect(check('POST', '/api/v1/booking/holds/h%2F1/seats').body).toEqual({ seatIds: ['y'] });
    counter.removeSeat('h1', '../y').subscribe();
    check('DELETE', '/api/v1/booking/holds/h1/seats/..%2Fy');
    counter.releaseHold('h1').subscribe();
    check('DELETE', '/api/v1/booking/holds/h1');
    counter.getHold('h1').subscribe();
    check('GET', '/api/v1/booking/holds/h1');
  });

  it('giữ ghế quầy treo quá 15 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { counter, ctrl } = setup();
    let err: unknown;
    counter.createHold('s1', ['x'], 'h1').subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/booking/holds');
    vi.advanceTimersByTime(14_999);
    expect(err).toBeUndefined();
    vi.advanceTimersByTime(2);
    expect((err as ApiError | undefined)?.code).toBe('NETWORK');
  });

  it('confirm gửi holdId và cách trả', () => {
    vi.useFakeTimers();
    const { counter, ctrl } = setup();
    let err: unknown;
    counter.confirm('h1', 'CARD').subscribe({ error: (e) => (err = e) });
    const r = ctrl.expectOne('/api/v1/booking/counter/orders');
    expect([r.request.method, r.request.body]).toEqual(['POST', { holdId: 'h1', paymentMethod: 'CARD' }]);
    vi.advanceTimersByTime(19_999);
    expect(err).toBeUndefined();
    vi.advanceTimersByTime(2);
    expect((err as ApiError | undefined)?.code).toBe('NETWORK');
  });

  it('order bóc .order', () => {
    const { counter, ctrl } = setup();
    let got: unknown;
    counter.order('a/b').subscribe((o) => (got = o));
    ctrl.expectOne('/api/v1/booking/admin/orders/a%2Fb').flush({ order: { id: 'a/b', code: 'X' }, events: [] });
    expect(got).toEqual({ id: 'a/b', code: 'X' });
  });

  it('checkin treo quá 10 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { checkin, ctrl } = setup();
    let err: unknown;
    const req = { code: '9PUUA8UA-1', showtimeIds: ['s1'] };
    checkin.check(req).subscribe({ error: (e) => (err = e) });
    const r = ctrl.expectOne('/api/v1/booking/checkin');
    expect([r.request.method, r.request.body]).toEqual(['POST', req]);
    vi.advanceTimersByTime(9_999);
    expect(err).toBeUndefined();
    vi.advanceTimersByTime(2);
    expect((err as ApiError | undefined)?.code).toBe('NETWORK');
  });

  it('stats nối id bằng dấu phẩy', () => {
    const { checkin, ctrl } = setup();
    checkin.stats(['s1', 's2']).subscribe();
    const r = ctrl.expectOne((q) => q.url === '/api/v1/booking/checkin/stats');
    expect(r.request.urlWithParams).toBe('/api/v1/booking/checkin/stats?showtimeId=s1,s2');
  });

  it('stats rỗng không gọi mạng', () => {
    const { checkin, ctrl } = setup();
    let got: unknown;
    checkin.stats([]).subscribe((v) => (got = v));
    ctrl.expectNone(() => true);
    expect(got).toEqual({ checkedIn: 0, sold: 0, guestsIn: 0, guests: 0 });
  });
});
