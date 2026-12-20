import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BookingApi } from './booking.api';
import { CatalogApi } from './catalog.api';
import { ApiError } from './errors';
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
