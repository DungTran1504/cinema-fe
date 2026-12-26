import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from './errors';
import { OrderQuery } from './models';
import { OrderAdminApi } from './order-admin.api';

const ORDERS = '/api/v1/booking/admin/orders';

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(OrderAdminApi), ctrl: TestBed.inject(HttpTestingController) };
}

describe('OrderAdminApi', () => {
  afterEach(() => vi.useRealTimers());

  it('danh sách: khóa có giá trị mới gửi, nhiều trạng thái cách nhau dấu phẩy', () => {
    const { api, ctrl } = setup();
    const sent = (q: Partial<OrderQuery>) => {
      api.list({ page: 0, size: 20, ...q }).subscribe();
      const { method, urlWithParams } = ctrl.expectOne((r) => r.url === ORDERS).request;
      return `${method} ${urlWithParams.replace(ORDERS, '')}`;
    };
    expect(
      sent({ cinemaId: 'c1', from: '2026-12-20', to: '2026-12-26', showtimeId: 's1', channel: 'COUNTER', status: ['PAID', 'REFUNDED'], noSeat: true, q: 'MX-7K3Q9P', page: 2 }),
    ).toBe('GET ?page=2&size=20&cinemaId=c1&from=2026-12-20&to=2026-12-26&showtimeId=s1&channel=COUNTER&status=PAID,REFUNDED&noSeat=true&q=MX-7K3Q9P');
    expect(sent({ cinemaId: '', from: undefined, status: [], noSeat: undefined, q: '' })).toBe('GET ?page=0&size=20');
    // khác với không gửi: bỏ các đơn không giữ được ghế
    expect(sent({ status: ['REFUNDED'], noSeat: false })).toBe('GET ?page=0&size=20&status=REFUNDED&noSeat=false');
    // dấu + không mã hóa thì server đọc thành khoảng trắng
    expect(sent({ q: '+84 901 234 567' })).toBe('GET ?page=0&size=20&q=%2B84%20901%20234%20567');
  });

  it('danh sách, chi tiết, hủy đơn: đúng phương thức, đường dẫn, thân; trả nguyên dữ liệu', () => {
    const { api, ctrl } = setup();
    const got: unknown[] = [];
    const keep = (v: unknown) => got.push(v);
    const page = { items: [], total: 286, tickets: 612 };
    api.list({ page: 0, size: 20 }).subscribe(keep);
    ctrl.expectOne((r) => r.url === ORDERS).flush(page);
    const detail = { order: { id: 'o/1', status: 'PAID' }, events: [{ status: 'PAID', note: null, at: '2026-12-26T12:00:00Z' }] };
    api.detail('o/1').subscribe(keep);
    const d = ctrl.expectOne(`${ORDERS}/o%2F1`);
    expect(d.request.method).toBe('GET');
    d.flush(detail);
    const done = { ...detail, order: { id: 'o/1', status: 'REFUNDED' } };
    api.refund('o/1', 'Khách đổi ý').subscribe(keep);
    const r = ctrl.expectOne(`${ORDERS}/o%2F1/refund`);
    expect([r.request.method, r.request.body]).toEqual(['POST', { reason: 'Khách đổi ý' }]);
    r.flush(done);
    expect(got).toEqual([page, detail, done]);
  });

  it('lỗi của server thành ApiError kèm chi tiết', () => {
    const { api, ctrl } = setup();
    let err: ApiError | undefined;
    api.refund('o1', 'Khách đổi ý').subscribe({ error: (e: ApiError) => (err = e) });
    ctrl.expectOne(`${ORDERS}/o1/refund`).flush({ code: 'TICKET_USED', message: 'Vé đã soát', details: { seatLabels: ['F7'] } }, { status: 409, statusText: 'Conflict' });
    expect(err).toBeInstanceOf(ApiError);
    expect([err!.code, err!.details]).toEqual(['TICKET_USED', { seatLabels: ['F7'] }]);
  });

  it('danh sách, chi tiết treo quá 15 giây, hủy đơn quá 20 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { api, ctrl } = setup();
    const codes: string[] = [];
    api.list({ page: 0, size: 20 }).subscribe({ error: (e: ApiError) => codes.push(`danh sách ${e.code}`) });
    api.detail('o1').subscribe({ error: (e: ApiError) => codes.push(`chi tiết ${e.code}`) });
    api.refund('o1', 'Khách đổi ý').subscribe({ error: (e: ApiError) => codes.push(`hủy ${e.code}`) });
    const all = ctrl.match(() => true);
    vi.advanceTimersByTime(14_999);
    expect([all.length, codes]).toEqual([3, []]);
    vi.advanceTimersByTime(1);
    expect(codes).toEqual(['danh sách NETWORK', 'chi tiết NETWORK']);
    vi.advanceTimersByTime(4_999);
    expect(codes).toHaveLength(2);
    vi.advanceTimersByTime(1);
    expect([codes[2], all.map((r) => r.cancelled)]).toEqual(['hủy NETWORK', [true, true, true]]);
  });
});
