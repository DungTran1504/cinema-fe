import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BookingApi } from './booking.api';
import { CatalogApi } from './catalog.api';
import { ApiError } from './errors';
import { CreateOrderRequest, OrderView } from './models';
import { TENANT_SLUG, tenantInterceptor } from './tenant';

function setup() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([tenantInterceptor])), provideHttpClientTesting(), { provide: TENANT_SLUG, useValue: 'may-xanh' }],
  });
  return { catalog: TestBed.inject(CatalogApi), booking: TestBed.inject(BookingApi), ctrl: TestBed.inject(HttpTestingController) };
}

describe('CatalogApi, BookingApi', () => {
  it('showtimes chỉ gửi tham số có giá trị', () => {
    const { catalog, ctrl } = setup();
    catalog.showtimes({ cinemaId: 'c1', date: '2026-12-13' }).subscribe();
    const req = ctrl.expectOne((r) => r.url === '/api/v1/core/public/showtimes');
    expect(req.request.params.keys().sort()).toEqual(['cinemaId', 'date']);
    expect(req.request.params.get('date')).toBe('2026-12-13');
    catalog.showtimes({ cinemaId: 'c1', date: '2026-12-13', movieId: 'm1' }).subscribe();
    expect(ctrl.expectOne((r) => r.url === '/api/v1/core/public/showtimes').request.params.get('movieId')).toBe('m1');
  });

  it('lỗi rạp thành ApiError', () => {
    const { catalog, ctrl } = setup();
    let err: unknown;
    catalog.cinemas().subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/core/public/cinemas').flush({ code: 'TENANT_NOT_FOUND', message: 'x', details: {} }, { status: 404, statusText: 'Not Found' });
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('TENANT_NOT_FOUND');
  });

  it('availability rỗng không gọi', () => {
    const { booking, ctrl } = setup();
    let got: unknown;
    booking.availability([]).subscribe((v) => (got = v));
    ctrl.expectNone(() => true);
    expect(got).toEqual([]);
    booking.availability(['a', 'b']).subscribe();
    expect(ctrl.expectOne((r) => r.url === '/api/v1/booking/showtimes/availability').request.urlWithParams).toContain('ids=a,b');
  });

  it('giữ ghế', () => {
    const { booking, ctrl } = setup();
    booking.createHold('s1', ['x']).subscribe();
    const c = ctrl.expectOne('/api/v1/booking/holds');
    expect(c.request.method).toBe('POST');
    expect(c.request.body).toEqual({ showtimeId: 's1', seatIds: ['x'] });
    booking.addSeats('h1', 't1', ['y']).subscribe();
    const a = ctrl.expectOne('/api/v1/booking/holds/h1/seats');
    expect(a.request.headers.get('X-Hold-Token')).toBe('t1');
    expect(a.request.body).toEqual({ seatIds: ['y'] });
    booking.removeSeat('h1', 't1', 'y').subscribe();
    expect(ctrl.expectOne('/api/v1/booking/holds/h1/seats/y').request.method).toBe('DELETE');
    booking.releaseHold('h1', 't1').subscribe();
    const r = ctrl.expectOne('/api/v1/booking/holds/h1');
    expect(r.request.method).toBe('DELETE');
    expect(r.request.headers.get('X-Hold-Token')).toBe('t1');
    booking.getHold('h1', 't1').subscribe();
    expect(ctrl.expectOne((q) => q.method === 'GET' && q.url === '/api/v1/booking/holds/h1').request.headers.get('X-Hold-Token')).toBe('t1');
  });

  it('seats và showtime', () => {
    const { booking, catalog, ctrl } = setup();
    booking.seats('s1').subscribe();
    ctrl.expectOne('/api/v1/booking/showtimes/s1/seats');
    catalog.showtime('s1').subscribe();
    ctrl.expectOne('/api/v1/core/public/showtimes/s1');
    catalog.movie('m1').subscribe();
    ctrl.expectOne('/api/v1/core/public/movies/m1');
    catalog.tenant().subscribe();
    ctrl.expectOne('/api/v1/core/public/tenant');
  });

  it('mã hoá tham số đường dẫn: id lạ không đẩy request sang đường dẫn khác', () => {
    const { booking, catalog, ctrl } = setup();
    catalog.movie('../../x').subscribe();
    ctrl.expectOne('/api/v1/core/public/movies/..%2F..%2Fx');
    catalog.showtime('../x').subscribe();
    ctrl.expectOne('/api/v1/core/public/showtimes/..%2Fx');
    booking.seats('../x').subscribe();
    ctrl.expectOne('/api/v1/booking/showtimes/..%2Fx/seats');
    booking.addSeats('h/1', 't1', ['y']).subscribe();
    ctrl.expectOne('/api/v1/booking/holds/h%2F1/seats');
    booking.removeSeat('h/1', 't1', '../y').subscribe();
    ctrl.expectOne('/api/v1/booking/holds/h%2F1/seats/..%2Fy');
    booking.releaseHold('h?1', 't1').subscribe();
    ctrl.expectOne((r) => r.method === 'DELETE' && r.url === '/api/v1/booking/holds/h%3F1');
    booking.getHold('h#1', 't1').subscribe();
    ctrl.expectOne((r) => r.method === 'GET' && r.url === '/api/v1/booking/holds/h%231');
  });
});

const ORDER: OrderView = {
  id: 'o1', code: 'MX7K3Q9P', status: 'PENDING_PAYMENT', channel: 'ONLINE', cinemaId: 'c1', amount: 190000, paymentMethod: 'ONLINE',
  paymentId: 'PM1', payUrl: 'http://localhost:18084/pay/PM1', paymentExpiresAt: '2026-12-12T12:45:00Z', createdAt: '2026-12-12T12:30:00Z',
  paidAt: null, customerName: 'Nguyễn Minh Anh', phone: '0912345678', email: null,
  showtime: { id: 's1', movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z',
    format: '2D', language: 'SUB', ageRating: 'T13', posterUrl: null },
  seats: [{ seatId: 'f7', label: 'F7', price: 95000, type: 'VIP' }], tickets: [], qr: null,
};

describe('BookingApi đơn hàng', () => {
  afterEach(() => vi.useRealTimers());

  it('createOrder gửi token và body', () => {
    const { booking, ctrl } = setup();
    const req: CreateOrderRequest = { holdId: 'h1', customerName: 'A', phone: '0912345678', email: null, returnUrl: 'http://x/don/{orderId}/xac-nhan' };
    let got: OrderView | undefined;
    booking.createOrder(req, 't1').subscribe((o) => (got = o));
    const c = ctrl.expectOne('/api/v1/booking/orders');
    expect(c.request.method).toBe('POST');
    expect(c.request.headers.get('X-Hold-Token')).toBe('t1');
    expect(c.request.body).toEqual(req);
    c.flush(ORDER);
    expect(got).toEqual(ORDER);
  });

  it('getOrder mã hoá id', () => {
    const { booking, ctrl } = setup();
    booking.getOrder('a/b', 't1').subscribe();
    const g = ctrl.expectOne((r) => r.method === 'GET' && r.url === '/api/v1/booking/orders/a%2Fb');
    expect(g.request.headers.get('X-Hold-Token')).toBe('t1');
  });

  it('createOrder treo quá 20 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { booking, ctrl } = setup();
    let err: unknown;
    booking.createOrder({ holdId: 'h1', customerName: 'A', phone: '0912345678', email: null, returnUrl: 'r' }, 't1').subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/booking/orders');
    vi.advanceTimersByTime(19_999);
    expect(err).toBeUndefined();
    vi.advanceTimersByTime(2);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('NETWORK');
  });

  it('getOrder treo quá 10 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { booking, ctrl } = setup();
    let err: unknown;
    booking.getOrder('o1', 't1').subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/booking/orders/o1');
    vi.advanceTimersByTime(10_001);
    expect((err as ApiError).code).toBe('NETWORK');
  });

  it('409 ORDER_PAYMENT_PENDING giữ mã lỗi', () => {
    const { booking, ctrl } = setup();
    let err: unknown;
    booking.createOrder({ holdId: 'h1', customerName: 'A', phone: '0912345678', email: null, returnUrl: 'r' }, 't1').subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/booking/orders').flush(
      { code: 'ORDER_PAYMENT_PENDING', message: 'Đơn đang tạo thanh toán, vui lòng thử lại sau giây lát', details: {} },
      { status: 409, statusText: 'Conflict' },
    );
    expect((err as ApiError).code).toBe('ORDER_PAYMENT_PENDING');
    expect((err as ApiError).message).toBe('Đơn đang tạo thanh toán, vui lòng thử lại sau giây lát');
  });

  it('lookup gửi mã và SĐT', () => {
    const { booking, ctrl } = setup();
    let got: OrderView | undefined;
    booking.lookup('MA123', '0912345678').subscribe((o) => (got = o));
    const r = ctrl.expectOne((q) => q.method === 'POST' && q.url === '/api/v1/booking/tickets/lookup');
    expect(r.request.body).toEqual({ code: 'MA123', phone: '0912345678' });
    expect(r.request.headers.has('X-Hold-Token')).toBe(false);
    r.flush(ORDER);
    expect(got).toEqual(ORDER);
  });

  it('lookup treo quá 10 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { booking, ctrl } = setup();
    let err: unknown;
    booking.lookup('MA123', '0912345678').subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/booking/tickets/lookup');
    vi.advanceTimersByTime(10_001);
    expect((err as ApiError).code).toBe('NETWORK');
  });

  it('429 RATE_LIMITED giữ mã lỗi', () => {
    const { booking, ctrl } = setup();
    let err: unknown;
    booking.lookup('MA123', '0912345678').subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/booking/tickets/lookup').flush(
      { code: 'RATE_LIMITED', message: 'Bạn tra cứu quá nhiều lần, vui lòng thử lại sau 1 phút', details: {} },
      { status: 429, statusText: 'Too Many Requests' },
    );
    expect((err as ApiError).code).toBe('RATE_LIMITED');
  });

  it('cancelOrder gửi token', () => {
    const { booking, ctrl } = setup();
    booking.cancelOrder('a/b', 't1').subscribe();
    const r = ctrl.expectOne((q) => q.method === 'POST' && q.url === '/api/v1/booking/orders/a%2Fb/cancel');
    expect(r.request.headers.get('X-Hold-Token')).toBe('t1');
  });

  it('cancelOrder treo quá 20 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { booking, ctrl } = setup();
    let err: unknown;
    booking.cancelOrder('o1', 't1').subscribe({ error: (e) => (err = e) });
    ctrl.expectOne('/api/v1/booking/orders/o1/cancel');
    vi.advanceTimersByTime(20_001);
    expect((err as ApiError).code).toBe('NETWORK');
  });
});
