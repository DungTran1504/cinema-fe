import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { OrderView } from '@cinema/api-client';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { POLL_TIMING, PollTiming } from '../../shared/order-poller';
import { saveOrder } from '../../shared/order.store';
import { ConfirmPage } from './confirm.page';

const URL = '/api/v1/booking/orders/o1';
const order = (status: OrderView['status'] = 'PENDING_PAYMENT'): OrderView => ({
  id: 'o1', code: 'MX7K3Q9P', status, channel: 'ONLINE', cinemaId: 'c1', amount: 190000, paymentMethod: 'ONLINE', paymentId: 'PM1',
  payUrl: 'http://pay/PM1', paymentExpiresAt: null, createdAt: '2026-12-12T11:00:00Z', paidAt: null, customerName: 'A', phone: '0912345678', email: null,
  showtime: { id: 's1', movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z', format: '2D', language: 'SUB', ageRating: 'T13', posterUrl: null },
  seats: [{ seatId: 'f7', label: 'F7', price: 95000, type: 'VIP' }, { seatId: 'f8', label: 'F8', price: 95000, type: 'VIP' }], tickets: [], qr: null,
});
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('ConfirmPage', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }));

  function setup(timing: PollTiming = { poll: 20, latePoll: 20, late: 60_000 }, stored = true) {
    if (stored) saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideFakeTenant(), { provide: POLL_TIMING, useValue: timing }],
    });
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const ctrl = TestBed.inject(HttpTestingController);
    const f: ComponentFixture<ConfirmPage> = TestBed.createComponent(ConfirmPage);
    f.componentRef.setInput('id', 'o1');
    const el = f.nativeElement as HTMLElement;
    const settle = async () => {
      await wait(0);
      await f.whenStable();
    };
    return { f, el, ctrl, nav, settle };
  }

  it('không có đơn đã lưu', async () => {
    const { el, ctrl, settle } = setup(undefined, false);
    await settle();
    expect(el.textContent).toContain('Không mở được đơn trên trình duyệt này');
    expect([...el.querySelectorAll('a')].find((a) => a.textContent!.includes('Tra cứu vé'))!.getAttribute('href')).toBe('/tra-cuu');
    ctrl.expectNone(URL);
  });

  it('đang chờ', async () => {
    const { el, ctrl, settle } = setup({ poll: 60_000, latePoll: 60_000, late: 60_000 });
    await settle();
    const r = ctrl.expectOne(URL);
    expect(r.request.headers.get('X-Hold-Token')).toBe('t1');
    r.flush(order());
    await settle();
    const text = el.textContent!;
    for (const s of ['Đang xác nhận thanh toán…', 'Thường chỉ mất vài giây. Bạn đừng đóng trang này nhé.', 'MX7K3Q9P', 'Hành Tinh Cuối Cùng · 19:30', 'F7, F8', '190.000\u00a0₫', 'Mã đơn', 'Số tiền'])
      expect(text).toContain(s);
    expect(el.querySelector('[role="status"]')).not.toBeNull();
  });

  it('PAID thì sang vé', async () => {
    const { ctrl, nav, settle } = setup();
    await settle();
    ctrl.expectOne(URL).flush(order('PAID'));
    await settle();
    expect(nav).toHaveBeenCalledWith(['/don', 'o1', 've'], { replaceUrl: true });
    await wait(60);
    ctrl.expectNone(URL);
  });

  it('CANCELLED thì sang thất bại', async () => {
    const { ctrl, nav, settle } = setup();
    await settle();
    ctrl.expectOne(URL).flush(order('CANCELLED'));
    await settle();
    expect(nav).toHaveBeenCalledWith(['/don', 'o1', 'that-bai'], { replaceUrl: true });
  });

  it('quá 30 giây', async () => {
    const { el, ctrl, settle, f } = setup({ poll: 60_000, latePoll: 60_000, late: 30 });
    await settle();
    ctrl.expectOne(URL).flush(order());
    await wait(60);
    await f.whenStable();
    expect(el.textContent).toContain('Thanh toán đang được xác nhận');
    expect(el.textContent).toContain('Vé sẽ hiện ở đây ngay khi có kết quả. Bạn cũng có thể tra cứu bằng mã đơn bên dưới.');
    const a = [...el.querySelectorAll('a')].find((x) => x.textContent!.includes('Tra cứu vé bằng mã đơn'))!;
    expect(a.getAttribute('href')).toBe('/tra-cuu?ma=MX7K3Q9P');
  });

  it('403 thì không mở được', async () => {
    const { el, ctrl, settle } = setup();
    await settle();
    ctrl.expectOne(URL).flush({ code: 'HOLD_FORBIDDEN', message: 'x', details: {} }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(el.textContent).toContain('Không mở được đơn trên trình duyệt này');
    await wait(60);
    ctrl.expectNone(URL);
  });

  it('tab ẩn thì dừng hỏi', async () => {
    const { ctrl, settle } = setup();
    await settle();
    ctrl.expectOne(URL).flush(order());
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    await wait(100);
    ctrl.expectNone(URL);
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    ctrl.expectOne(URL);
  });
});
