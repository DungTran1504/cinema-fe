import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { HoldResult, MovieView, OrderView, SeatMapSnapshot, SeatStateDto, ServerClock, ShowtimeDetail } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { TenantStore } from '../../core/tenant.store';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { loadOrder, saveOrder } from '../../shared/order.store';
import { REDIRECT } from '../../shared/redirect';
import { loadHold, saveHold } from '../seats/hold.store';
import { CheckoutPage } from './checkout.page';

const CORE = '/api/v1/core/public';
const B = '/api/v1/booking';
const NOW = '2026-12-12T11:00:00Z'; // 18:00 T7 12/12 giờ VN

const MOVIE: MovieView = {
  id: 'm1', title: 'Hành Tinh Cuối Cùng', durationMinutes: 128, ageRating: 'T13', genres: ['Khoa học viễn tưởng'], language: null,
  description: null, director: null, castNames: null, posterUrl: null, releaseDate: '2026-12-05', status: 'NOW_SHOWING', version: 0,
};
const DETAIL: ShowtimeDetail = {
  id: 's1', movie: MOVIE, cinemaId: 'c1', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z',
  endsAt: '2026-12-12T14:38:00Z', salesCloseAt: '2026-12-12T12:45:00Z', format: '2D', language: 'SUB', status: 'ON_SALE',
  prices: { NORMAL: 75000, VIP: 95000, COUPLE: 180000 },
};
const vip = (seatId: string, label: string, col: number): SeatStateDto => ({ seatId, label, type: 'VIP', price: 95000, status: 'HELD', heldBy: 'ONLINE', row: 5, col, span: 1 });
const snap = (extra: Partial<SeatMapSnapshot> = {}): SeatMapSnapshot => ({
  showtimeId: 's1', version: 1, salesStatus: 'ON_SALE', salesCloseAt: '2026-12-12T12:45:00Z', startsAt: '2026-12-12T12:30:00Z',
  movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', rows: 6, cols: 10, rowLabels: ['A', 'B', 'C', 'D', 'E', 'F'],
  seats: [vip('f8', 'F8', 7), vip('f7', 'F7', 6)], ...extra,
});
const hold = (extra: Partial<HoldResult> = {}): HoldResult => ({ holdId: 'h1', holdToken: null, expiresAt: '2026-12-12T11:07:00Z', seatIds: ['f7', 'f8'], status: 'ACTIVE', ...extra });
const order = (extra: Partial<OrderView> = {}): OrderView => ({
  id: 'o1', code: 'MX7K3Q9P', status: 'PENDING_PAYMENT', channel: 'ONLINE', cinemaId: 'c1', amount: 190000, paymentMethod: 'ONLINE',
  paymentId: 'PM1', payUrl: 'http://localhost:18084/pay/PM1', paymentExpiresAt: '2026-12-12T11:12:00Z', createdAt: NOW, paidAt: null,
  customerName: 'Nguyễn Minh Anh', phone: '0912345678', email: null,
  showtime: { id: 's1', movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z', format: '2D', language: 'SUB', ageRating: 'T13', posterUrl: null },
  seats: [{ seatId: 'f7', label: 'F7', price: 95000, type: 'VIP' }, { seatId: 'f8', label: 'F8', price: 95000, type: 'VIP' }], tickets: [], qr: null,
  ...extra,
});

describe('CheckoutPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(() => vi.useRealTimers());

  function setup(withHold = true) {
    if (withHold) saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T11:07:00Z' });
    const redirect = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideFakeTenant(), { provide: REDIRECT, useValue: redirect }],
    });
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const ctrl = TestBed.inject(HttpTestingController);
    const f: ComponentFixture<CheckoutPage> = TestBed.createComponent(CheckoutPage);
    f.componentRef.setInput('id', 's1');
    const el = f.nativeElement as HTMLElement;
    const settle = async () => {
      await new Promise((r) => setTimeout(r));
      await f.whenStable();
    };
    const boot = async (h = hold(), s = snap(), d = DETAIL) => {
      await settle();
      ctrl.expectOne(`${CORE}/showtimes/s1`).flush(d);
      ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(s);
      ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`).flush(h);
      await settle();
    };
    const input = (ac: string) => el.querySelector<HTMLInputElement>(`input[autocomplete="${ac}"]`)!;
    const type = (ac: string, v: string) => {
      const i = input(ac);
      i.value = v;
      i.dispatchEvent(new Event('input'));
      i.dispatchEvent(new Event('blur'));
    };
    const payBtn = () => [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.includes('Thanh toán 190.000'))!;
    const fill = () => {
      type('name', 'Nguyễn Minh Anh');
      type('tel', '0912 345 678');
    };
    const posts = () => ctrl.match((r) => r.method === 'POST' && r.url === `${B}/orders`);
    const toasts = () => TestBed.inject(ToastService).toasts().map((t) => t.message);
    return { f, el, ctrl, nav, redirect, settle, boot, input, type, payBtn, fill, posts, toasts };
  }

  it('không có lượt giữ thì về chọn ghế', async () => {
    const { nav, ctrl, settle } = setup(false);
    await settle();
    expect(nav).toHaveBeenCalledWith(['/suat', 's1', 'chon-ghe'], { replaceUrl: true });
    ctrl.expectNone((r) => r.url.includes('/holds'));
  });

  it('tóm tắt đơn', async () => {
    const { el, boot } = setup();
    await boot();
    const text = el.textContent!;
    for (const s of ['Ghế F7 · VIP', 'Ghế F8 · VIP', '190.000\u00a0₫', 'Thanh toán 190.000\u00a0₫', '19:30 · T7 · 12/12', '2D · Phụ đề', 'Mây Xanh Quận 1', 'Phòng 3', 'Thông tin nhận vé', 'Tổng cộng'])
      expect(text).toContain(s);
    expect(el.querySelector('[aria-label="Quay lại chọn ghế"]')!.getAttribute('href')).toBe('/suat/s1/chon-ghe');
  });

  it('đồng hồ theo giờ server', async () => {
    const { el, boot } = setup();
    TestBed.inject(ServerClock).observe(new Date(Date.now() + 300_000).toUTCString());
    await boot(hold({ expiresAt: '2026-12-12T11:12:00Z' }));
    expect(el.querySelector('.cb-timer')!.textContent).toContain('07:00');
  });

  it('lỗi form', async () => {
    const { el, f, boot, payBtn, posts, input, type } = setup();
    await boot();
    payBtn().click();
    f.detectChanges();
    expect(posts().length).toBe(0);
    expect(el.textContent).toContain('Bạn nhập họ tên nhé');
    expect(el.textContent).toContain('Số điện thoại gồm 10 số, bắt đầu bằng 0');
    expect(document.activeElement).toBe(input('name'));
    expect(input('name').getAttribute('aria-invalid')).toBe('true');
    type('email', 'abc');
    f.detectChanges();
    expect(el.textContent).toContain('Email chưa đúng dạng, ví dụ ban@email.com');
  });

  it('tạo đơn rồi chuyển sang cổng', async () => {
    const { boot, fill, payBtn, ctrl, redirect, settle } = setup();
    await boot();
    fill();
    payBtn().click();
    const req = ctrl.expectOne((r) => r.method === 'POST' && r.url === `${B}/orders`);
    expect(req.request.headers.get('X-Hold-Token')).toBe('t1');
    expect(req.request.body).toEqual({ holdId: 'h1', customerName: 'Nguyễn Minh Anh', phone: '0912 345 678', email: null, returnUrl: location.origin + '/don/{orderId}/xac-nhan' });
    req.flush(order());
    await settle();
    expect(redirect).toHaveBeenCalledWith('http://localhost:18084/pay/PM1');
    expect(loadOrder('o1')).toMatchObject({ holdToken: 't1', showtimeId: 's1', holdId: 'h1' });
  });

  it('bấm 2 lần chỉ 1 đơn', async () => {
    const { boot, fill, payBtn, posts, f } = setup();
    await boot();
    fill();
    payBtn().click();
    f.detectChanges();
    payBtn().click();
    expect(posts().length).toBe(1);
  });

  it('gửi form 2 lần liền (Enter) chỉ 1 đơn', async () => {
    const { el, boot, fill, posts } = setup();
    await boot();
    fill();
    const form = el.querySelector<HTMLFormElement>('#checkout-form')!;
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(posts().length).toBe(1);
  });

  it('payUrl không phải http(s) thì không chuyển, báo lỗi', async () => {
    const { boot, fill, payBtn, ctrl, settle, redirect, toasts, f } = setup();
    await boot();
    fill();
    payBtn().click();
    ctrl.expectOne((r) => r.method === 'POST').flush(order({ payUrl: 'javascript:alert(1)' }));
    await settle();
    f.detectChanges();
    expect(redirect).not.toHaveBeenCalled();
    expect(toasts().length).toBe(1);
    expect(payBtn().disabled).toBe(false);
  });

  it('về từ bfcache thì bấm lại được', async () => {
    const { boot, fill, payBtn, ctrl, settle, posts, f } = setup();
    await boot();
    fill();
    payBtn().click();
    ctrl.expectOne((r) => r.method === 'POST' && r.url === `${B}/orders`).flush(order());
    await settle();
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await settle();
    ctrl.expectOne(`${CORE}/showtimes/s1`).flush(DETAIL);
    ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(snap());
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`).flush(hold({ status: 'CONVERTED' }));
    await settle();
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/o1`).flush(order());
    await settle();
    f.detectChanges();
    expect(payBtn().disabled).toBe(false);
    payBtn().click();
    expect(posts().length).toBe(1);
  });

  it('Enter trong ô gửi form', async () => {
    const { el, boot, fill, posts } = setup();
    await boot();
    fill();
    el.querySelector('form#checkout-form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(posts().length).toBe(1);
  });

  it('410 thì hộp thoại hết giờ', async () => {
    const { el, boot, fill, payBtn, ctrl, settle, nav } = setup();
    await boot();
    fill();
    payBtn().click();
    ctrl.expectOne((r) => r.method === 'POST').flush({ code: 'HOLD_EXPIRED', message: 'Lượt giữ ghế đã hết hạn', details: {} }, { status: 410, statusText: 'Gone' });
    await settle();
    expect(el.textContent).toContain('Hết thời gian giữ ghế');
    const btns = [...el.querySelectorAll('button')].map((b) => b.textContent!.trim());
    expect(btns).not.toContain('Đóng');
    expect(loadHold('s1')).toBeNull();
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Chọn lại')!.click();
    expect(nav).toHaveBeenCalledWith(['/suat', 's1', 'chon-ghe']);
  });

  it('cổng bận thì toast, bấm lại được', async () => {
    const { boot, fill, payBtn, ctrl, settle, toasts, f } = setup();
    await boot();
    fill();
    payBtn().click();
    ctrl.expectOne((r) => r.method === 'POST').flush({ code: 'PAYMENT_GATEWAY_UNAVAILABLE', message: 'Cổng thanh toán đang bận, vui lòng thử lại', details: {} }, { status: 502, statusText: 'Bad Gateway' });
    await settle();
    f.detectChanges();
    expect(toasts()).toContain('Cổng thanh toán đang bận, vui lòng thử lại');
    expect(payBtn().disabled).toBe(false);
  });

  it('server báo sai SĐT', async () => {
    const { el, boot, fill, payBtn, ctrl, settle } = setup();
    await boot();
    fill();
    payBtn().click();
    ctrl.expectOne((r) => r.method === 'POST').flush({ code: 'VALIDATION_FAILED', message: 'x', details: { fields: { phone: 'sai' } } }, { status: 400, statusText: 'Bad Request' });
    await settle();
    expect(el.textContent).toContain('Số điện thoại gồm 10 số, bắt đầu bằng 0');
  });

  it('rạp tạm ngưng khi tạo đơn', async () => {
    const { boot, fill, payBtn, ctrl, settle, nav } = setup();
    await boot();
    fill();
    payBtn().click();
    ctrl.expectOne((r) => r.method === 'POST').flush({ code: 'ONLINE_SALES_PAUSED', message: 'Rạp đang tạm ngưng bán vé online', details: {} }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(TestBed.inject(TenantStore).onlineSales()).toBe(false);
    expect(nav).toHaveBeenCalledWith(['/rap-tam-ngung'], { skipLocationChange: true });
  });

  it('server báo lỗi không thuộc ô nào ⇒ toast, bấm lại được', async () => {
    const { boot, fill, payBtn, ctrl, settle, toasts, f } = setup();
    await boot();
    fill();
    payBtn().click();
    ctrl.expectOne((r) => r.method === 'POST').flush({ code: 'VALIDATION_FAILED', message: 'Chưa chọn ghế', details: { fields: { seatIds: 'rỗng' } } }, { status: 400, statusText: 'Bad Request' });
    await settle();
    f.detectChanges();
    expect(toasts()).toContain('Chưa chọn ghế');
    expect(payBtn().disabled).toBe(false);
  });

  it('lượt giữ đã thành đơn chờ trả', async () => {
    saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    const { el, boot, ctrl, settle, input } = setup();
    await boot(hold({ status: 'CONVERTED' }));
    ctrl.expectOne((r) => r.url === `${B}/orders/o1`).flush(order());
    await settle();
    expect(input('name').value).toBe('Nguyễn Minh Anh');
    expect(input('tel').value).toBe('0912345678');
    expect(el.querySelector('.cb-timer')!.textContent).toContain('12:00');
  });

  it('đơn đã có thì khoá ô người nhận và báo', async () => {
    saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    const { el, boot, ctrl, settle, input, f } = setup();
    await boot(hold({ status: 'CONVERTED' }));
    ctrl.expectOne((r) => r.url === `${B}/orders/o1`).flush(order());
    await settle();
    f.detectChanges();
    expect(['name', 'tel', 'email'].map((ac) => input(ac).readOnly)).toEqual([true, true, true]);
    expect(el.textContent).toContain('Đơn đã tạo nên thông tin nhận vé giữ như lúc tạo đơn.');
  });

  it('lượt giữ còn hạn thì sửa được ô người nhận', async () => {
    const { el, boot, input } = setup();
    await boot();
    expect(input('name').readOnly).toBe(false);
    expect(el.textContent).not.toContain('Đơn đã tạo nên');
  });

  it('lượt giữ đã thành đơn đã trả', async () => {
    saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    const { boot, ctrl, settle, nav } = setup();
    await boot(hold({ status: 'CONVERTED' }));
    ctrl.expectOne((r) => r.url === `${B}/orders/o1`).flush(order({ status: 'PAID' }));
    await settle();
    expect(nav).toHaveBeenCalledWith(['/don', 'o1', 've'], { replaceUrl: true });
  });

  it('đơn đã xong thì giữ khung xương trong lúc chuyển màn', async () => {
    saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    const { el, boot, ctrl, settle, f } = setup();
    await boot(hold({ status: 'CONVERTED' }));
    ctrl.expectOne((r) => r.url === `${B}/orders/o1`).flush(order({ status: 'CANCELLED' }));
    await settle();
    f.detectChanges();
    expect(el.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(el.querySelector('#checkout-form')).toBeNull();
  });

  it('mất mạng thì Thử lại tải lại', async () => {
    const { el, ctrl, settle } = setup();
    await settle();
    ctrl.expectOne(`${CORE}/showtimes/s1`).error(new ProgressEvent('error'), { status: 0 });
    ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(snap());
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`).flush(hold());
    await settle();
    expect(el.querySelector('app-offline-state')).not.toBeNull();
    [...el.querySelectorAll<HTMLButtonElement>('.cb-state button')].find((b) => b.textContent!.trim() === 'Thử lại')!.click();
    await settle();
    ctrl.expectOne(`${CORE}/showtimes/s1`);
  });

  it('thử lại sau thất bại thì điền sẵn người nhận', async () => {
    const { boot, ctrl, settle, input, f, payBtn, posts } = setup();
    await boot(hold({ orderId: 'o1' }));
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/o1`).flush(order({ status: 'CANCELLED', paymentStatus: 'FAILED' }));
    await settle();
    f.detectChanges();
    expect(input('name').value).toBe('Nguyễn Minh Anh');
    expect(input('tel').value).toBe('0912345678');
    expect(input('name').readOnly).toBe(false);
    payBtn().click();
    expect(posts().length).toBe(1);
  });

  it('ACTIVE có đơn nhưng không đọc được đơn thì vẫn dùng form trống', async () => {
    const { boot, ctrl, settle, input, f } = setup();
    await boot(hold({ orderId: 'o1' }));
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/o1`).flush({ code: 'X' }, { status: 500, statusText: 'err' });
    await settle();
    f.detectChanges();
    expect(input('name').value).toBe('');
    expect(input('name').readOnly).toBe(false);
  });

  it('mất đơn đã lưu vẫn trả tiếp', async () => {
    const { el, boot, ctrl, settle, input, f } = setup();
    await boot(hold({ status: 'CONVERTED', orderId: 'o1' }));
    const r = ctrl.expectOne((x) => x.method === 'GET' && x.url === `${B}/orders/o1`);
    expect(r.request.headers.get('X-Hold-Token')).toBe('t1');
    r.flush(order({ paymentExpiresAt: '2026-12-12T11:12:00Z' }));
    await settle();
    f.detectChanges();
    expect(input('name').readOnly).toBe(true);
    expect(el.querySelector('.cb-timer')!.textContent).toContain('12:00');
    expect(el.textContent).not.toContain('Hết thời gian giữ ghế');
    expect(loadOrder('o1')?.holdToken).toBe('t1');
  });

  it('đơn mới nhất theo server', async () => {
    saveOrder({ orderId: 'o-cu', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    const { boot, ctrl, settle } = setup();
    await boot(hold({ status: 'CONVERTED', orderId: 'o2' }));
    ctrl.expectNone((x) => x.url === `${B}/orders/o-cu`);
    ctrl.expectOne((x) => x.method === 'GET' && x.url === `${B}/orders/o2`).flush(order({ id: 'o2' }));
    await settle();
  });

  it('đã thành đơn nhưng không biết đơn nào', async () => {
    const { el, boot, ctrl } = setup();
    await boot(hold({ status: 'CONVERTED', orderId: null }));
    ctrl.expectNone((x) => x.url.includes('/orders/'));
    expect(el.textContent).toContain('Hết thời gian giữ ghế');
    expect(loadHold('s1')).toBeNull();
  });

  describe('phim ngừng chiếu', () => {
    // Backend: suất báo CLOSED, sơ đồ ghế vẫn ON_SALE vì quầy còn bán.
    const STOPPED: ShowtimeDetail = { ...DETAIL, status: 'CLOSED', movie: { ...MOVIE, status: 'STOPPED' } };
    const HOME = '/?cum=c1&ngay=2026-12-12';
    const CLOSED = 'Suất này đã ngừng bán vé online';
    const title = (el: HTMLElement) => el.querySelector('.cb-state__title')?.textContent?.trim() ?? '';
    const link = (el: HTMLElement) => el.querySelector('.cb-state__actions a')?.getAttribute('href');
    const getOrder = (ctrl: HttpTestingController) => ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/o1`);
    const refuse = (ctrl: HttpTestingController) =>
      ctrl.expectOne((r) => r.method === 'POST' && r.url === `${B}/orders`).flush({ code: 'SALES_CLOSED', message: 'Suất chiếu đã ngừng bán', details: {} }, { status: 409, statusText: 'Conflict' });

    it('chưa có đơn: đóng bán ngay, link về trang chủ, không còn form và đồng hồ', async () => {
      const { el, boot } = setup();
      await boot(hold(), snap(), STOPPED);
      expect([title(el), link(el), el.querySelector('#checkout-form'), el.querySelector('.cb-timer')]).toEqual([CLOSED, HOME, null, null]);
      expect(el.textContent).toContain('Suất 19:30 · Hành Tinh Cuối Cùng đã đóng bán trên trang này.');
    });

    it('lượt giữ cũng đã hết hạn: chỉ báo đóng bán, không mời chọn lại ghế', async () => {
      const { el, boot } = setup();
      await boot(hold({ status: 'EXPIRED' }), snap(), STOPPED);
      expect([title(el), el.querySelector('.cb-dialog')]).toEqual([CLOSED, null]);
    });

    it('đơn trước đã hủy, lượt giữ còn: vẫn là chưa có đơn chờ nên đóng bán', async () => {
      const { el, boot, ctrl, settle } = setup();
      await boot(hold({ orderId: 'o1' }), snap(), STOPPED);
      getOrder(ctrl).flush(order({ status: 'CANCELLED', paymentStatus: 'FAILED' }));
      await settle();
      expect(title(el)).toBe(CLOSED);
    });

    it('có đơn chờ trả: không bị chặn, bấm Thanh toán thì sang cổng', async () => {
      const { el, boot, ctrl, settle, f, input, payBtn, redirect } = setup();
      await boot(hold({ status: 'CONVERTED', orderId: 'o1' }), snap(), STOPPED);
      getOrder(ctrl).flush(order());
      await settle();
      f.detectChanges();
      expect([title(el), input('name').readOnly, el.querySelector('.cb-timer')!.textContent!.includes('12:00')]).toEqual(['', true, true]);
      payBtn().click();
      ctrl.expectOne((r) => r.method === 'POST' && r.url === `${B}/orders`).flush(order());
      await settle();
      expect(redirect).toHaveBeenCalledWith('http://localhost:18084/pay/PM1');
    });

    it('phim ngừng chiếu lúc khách ở cổng, Back về từ bfcache: vẫn trả tiếp được', async () => {
      const { el, boot, fill, payBtn, ctrl, settle, posts, f } = setup();
      await boot();
      fill();
      payBtn().click();
      ctrl.expectOne((r) => r.method === 'POST' && r.url === `${B}/orders`).flush(order());
      await settle();
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      await boot(hold({ status: 'CONVERTED', orderId: 'o1' }), snap(), STOPPED);
      getOrder(ctrl).flush(order());
      await settle();
      f.detectChanges();
      expect(title(el)).toBe('');
      payBtn().click();
      expect(posts().length).toBe(1);
    });

    it('đóng bán vì quá giờ thì như trước: có đơn chờ trả vẫn là màn đóng bán, đồng hồ của đơn còn chạy', async () => {
      const { el, boot, ctrl, settle } = setup();
      await boot(hold({ status: 'CONVERTED', orderId: 'o1' }), snap({ salesStatus: 'CLOSED' }), { ...DETAIL, status: 'CLOSED' });
      getOrder(ctrl).flush(order());
      await settle();
      expect([title(el), link(el), el.querySelector('.cb-timer') !== null]).toEqual([CLOSED, '/phim/m1?ngay=2026-12-12', true]);
    });

    it('bấm Thanh toán bị SALES_CLOSED: màn đóng bán, hỏi lại suất để link dùng được, hết giờ giữ cũng không hiện hộp chọn lại', async () => {
      const { el, boot, fill, payBtn, ctrl, settle, f, toasts, redirect } = setup();
      await boot();
      fill();
      payBtn().click();
      refuse(ctrl);
      await settle();
      expect([title(el), el.querySelector('.cb-timer'), toasts()]).toEqual([CLOSED, null, []]);
      ctrl.expectOne(`${CORE}/showtimes/s1`).flush(STOPPED);
      await settle();
      expect([title(el), link(el)]).toEqual([CLOSED, HOME]);
      vi.setSystemTime(new Date('2026-12-12T11:08:00Z'));
      await new Promise((r) => setTimeout(r, 1100));
      await f.whenStable();
      expect([title(el), el.querySelector('.cb-dialog'), redirect.mock.calls]).toEqual([CLOSED, null, []]);
      ctrl.verify();
    });

    it('có đơn chờ trả mà đơn hết giờ ngay trên màn: đóng bán, không mời chọn lại ghế', async () => {
      const { el, boot, ctrl, settle, f } = setup();
      await boot(hold({ status: 'CONVERTED', orderId: 'o1' }), snap(), STOPPED);
      getOrder(ctrl).flush(order());
      await settle();
      expect(title(el)).toBe('');
      vi.setSystemTime(new Date('2026-12-12T11:30:00Z'));
      await new Promise((r) => setTimeout(r, 1100));
      await f.whenStable();
      expect([title(el), el.querySelector('.cb-dialog'), el.querySelector('.cb-timer')]).toEqual([CLOSED, null, null]);
    });

    it('đơn đã hủy ở tab khác rồi bấm Thanh toán: SALES_CLOSED nghĩa là hết đơn chờ, thôi đếm giờ', async () => {
      const { el, boot, ctrl, settle, f, payBtn } = setup();
      await boot(hold({ status: 'CONVERTED', orderId: 'o1' }), snap(), STOPPED);
      getOrder(ctrl).flush(order());
      await settle();
      f.detectChanges();
      payBtn().click();
      refuse(ctrl);
      await settle();
      expect([title(el), el.querySelector('.cb-timer'), el.querySelector('.co-state')!.getAttribute('role')]).toEqual([CLOSED, null, 'alert']);
    });

    it('SALES_CLOSED mà hỏi lại suất bị lỗi: vẫn màn đóng bán, link về trang phim', async () => {
      const { el, boot, fill, payBtn, ctrl, settle } = setup();
      await boot();
      fill();
      payBtn().click();
      refuse(ctrl);
      await settle();
      ctrl.expectOne(`${CORE}/showtimes/s1`).error(new ProgressEvent('error'), { status: 0 });
      await settle();
      expect([title(el), link(el)]).toEqual([CLOSED, '/phim/m1?ngay=2026-12-12']);
    });
  });

  it('lượt giữ hết hạn', async () => {
    const { el, boot } = setup();
    await boot(hold({ status: 'EXPIRED' }));
    expect(el.textContent).toContain('Hết thời gian giữ ghế');
    expect(loadHold('s1')).toBeNull();
  });

  it('hết giờ trên trang', async () => {
    const { el, boot, f } = setup();
    await boot();
    expect(el.textContent).not.toContain('Hết thời gian giữ ghế');
    vi.setSystemTime(new Date('2026-12-12T11:08:00Z'));
    await new Promise((r) => setTimeout(r, 1100));
    await f.whenStable();
    expect(el.textContent).toContain('Hết thời gian giữ ghế');
  });
});
