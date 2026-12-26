import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { HoldResult, OrderView } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { loadOrder, saveOrder } from '../../shared/order.store';
import { loadHold, saveHold } from '../seats/hold.store';
import { FailedPage } from './failed.page';

const B = '/api/v1/booking';
const NOW = '2026-12-12T11:00:00Z';
const order = (extra: Partial<OrderView> = {}): OrderView => ({
  id: 'o1', code: 'MX-7K3Q9P', status: 'CANCELLED', paymentStatus: 'FAILED', channel: 'ONLINE', cinemaId: 'c1', amount: 190000, paymentMethod: 'ONLINE',
  paymentId: 'PM1', payUrl: 'http://pay/PM1', paymentExpiresAt: null, createdAt: NOW, paidAt: null, customerName: 'Nguyễn Minh Anh', phone: '0912345678', email: null,
  showtime: { id: 's1', movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z', format: '2D', language: 'SUB', ageRating: 'T13', posterUrl: null },
  seats: [{ seatId: 'f7', label: 'F7', price: 95000, type: 'VIP' }, { seatId: 'f8', label: 'F8', price: 95000, type: 'VIP' }], tickets: [], qr: null,
  ...extra,
});
const hold = (extra: Partial<HoldResult> = {}): HoldResult => ({ holdId: 'h1', holdToken: null, expiresAt: '2026-12-12T11:06:10Z', seatIds: ['f7', 'f8'], status: 'ACTIVE', ...extra });
const SHOWTIME = '/api/v1/core/public/showtimes/s1';
const SHOW = { id: 's1', status: 'ON_SALE', cinemaId: 'c1', startsAt: '2026-12-12T12:30:00Z', movie: { id: 'm1', status: 'NOW_SHOWING' } };
const wait = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const norm = (s: string | null) => (s ?? '').replace(/[ \t\r\n]+/g, ' ');

describe('FailedPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(NOW));
  });
  afterEach(() => vi.useRealTimers());

  function setup(stored = true) {
    if (stored) saveOrder({ orderId: 'o1', holdId: 'h1', holdToken: 't1', showtimeId: 's1', startsAt: '2026-12-12T12:30:00Z' });
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideFakeTenant()] });
    const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const ctrl = TestBed.inject(HttpTestingController);
    const f: ComponentFixture<FailedPage> = TestBed.createComponent(FailedPage);
    f.componentRef.setInput('id', 'o1');
    const el = f.nativeElement as HTMLElement;
    const settle = async () => {
      await wait();
      await f.whenStable();
      f.detectChanges();
    };
    const getOrder = (id = 'o1') => ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/${id}`);
    const getHold = () => ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`);
    /** Tải đơn rồi lượt giữ. */
    const boot = async (o: OrderView = order(), h: HoldResult = hold(), show: object | null = SHOW) => {
      await settle();
      getOrder().flush(o);
      await settle();
      getHold().flush(h);
      await settle();
      ctrl.match((r) => r.url === SHOWTIME).forEach((r) => (show ? r.flush(show) : r.flush({ code: 'NOT_FOUND' }, { status: 404, statusText: 'x' })));
      await settle();
    };
    const link = (text: string) => [...el.querySelectorAll('a')].find((a) => a.textContent!.trim() === text);
    return { f, el, ctrl, nav, settle, boot, getOrder, getHold, link };
  }

  it('không có đơn đã lưu', async () => {
    const { el, ctrl, settle, link } = setup(false);
    await settle();
    expect(el.textContent).toContain('Không mở được đơn trên trình duyệt này');
    expect(link('Tra cứu vé')!.getAttribute('href')).toBe('/tra-cuu');
    ctrl.expectNone(() => true);
  });

  it('thất bại, ghế còn giữ', async () => {
    const { el, boot, ctrl, link } = setup();
    await boot();
    const text = norm(el.textContent);
    for (const s of [
      'Thanh toán không thành công',
      'Cổng thanh toán báo giao dịch không thành công. Bạn chưa bị trừ tiền.',
      'Ghế F7, F8 vẫn được giữ cho bạn.',
      'Mã đơn', 'MX-7K3Q9P', 'Suất', 'Hành Tinh Cuối Cùng · 19:30', 'Số tiền', '190.000\u00a0₫',
    ])
      expect(text).toContain(s);
    expect(el.querySelector('.cb-timer')!.textContent).toContain('06:10');
    expect(link('Thử thanh toán lại')!.getAttribute('href')).toBe('/suat/s1/thanh-toan');
    expect(link('Đổi ghế')!.getAttribute('href')).toBe('/suat/s1/chon-ghe');
    expect(link('Chọn lại ghế')).toBeUndefined();
    expect(loadHold('s1')?.holdId).toBe('h1');
    ctrl.verify();
  });

  it('gửi X-Hold-Token khi hỏi đơn và lượt giữ', async () => {
    const { settle, getOrder, getHold } = setup();
    await settle();
    const r = getOrder();
    expect(r.request.headers.get('X-Hold-Token')).toBe('t1');
    r.flush(order());
    await settle();
    const h = getHold();
    expect(h.request.headers.get('X-Hold-Token')).toBe('t1');
    h.flush(hold());
  });

  it('đã hủy, hết giờ giữ ghế', async () => {
    const { el, boot, link } = setup();
    await boot(order({ paymentStatus: 'CANCELLED' }), hold({ status: 'EXPIRED' }));
    const text = norm(el.textContent);
    expect(text).toContain('Bạn đã hủy thanh toán');
    expect(text).toContain('Chưa có khoản tiền nào bị trừ.');
    expect(text).toContain('Đã hết thời gian giữ ghế. Ghế F7, F8 đã được nhả cho người khác.');
    expect(link('Chọn lại ghế')!.getAttribute('href')).toBe('/suat/s1/chon-ghe');
    expect(link('Về trang chủ rạp')!.getAttribute('href')).toBe('/?cum=c1');
    expect(link('Thử thanh toán lại')).toBeUndefined();
    expect(loadHold('s1')).toBeNull();
  });

  it.each([
    ['phim ngừng chiếu, ghế còn giữ', hold(), { ...SHOW, status: 'CLOSED', movie: { id: 'm1', status: 'STOPPED' } }, '/?cum=c1&ngay=2026-12-12'],
    ['đã đóng bán, hết giờ giữ ghế', hold({ status: 'EXPIRED' }), { ...SHOW, status: 'CLOSED' }, '/phim/m1?ngay=2026-12-12'],
    ['suất không còn', hold({ status: 'EXPIRED' }), null, '/?cum=c1&ngay=2026-12-12'],
  ])('%s: không mời trả lại hay chọn lại ghế, chỉ sang suất khác', async (_, h, show, href) => {
    const { el, boot, link } = setup();
    await boot(order(), h, show);
    const said = norm(el.textContent);
    expect(said).toContain('Suất này đã ngừng bán vé online nên không thanh toán lại được. Bạn chọn suất khác, hoặc hỏi quầy của rạp nếu còn ghế.');
    expect([said.includes('vẫn được giữ cho bạn'), said.includes('Đã hết thời gian giữ ghế')]).toEqual([false, false]);
    expect(['Thử thanh toán lại', 'Đổi ghế', 'Chọn lại ghế'].map(link)).toEqual([undefined, undefined, undefined]);
    expect([link('Xem suất khác')?.getAttribute('href'), el.querySelector('.cb-timer')]).toEqual([href, null]);
  });

  describe('đóng bán thì nhả ghế', () => {
    const CLOSED = { ...SHOW, status: 'CLOSED' };
    const releases = (ctrl: HttpTestingController) => ctrl.match((r) => r.method === 'DELETE');

    it('đóng bán: nhả lượt giữ còn hạn', async () => {
      const { el, boot, ctrl, settle } = setup();
      await boot(order(), hold(), CLOSED);
      const rel = releases(ctrl);
      expect(rel.map((r) => [r.request.url, r.request.headers.get('X-Hold-Token')])).toEqual([[`${B}/holds/h1`, 't1']]);
      rel[0].flush(null);
      await settle();
      expect([loadHold('s1'), el.textContent!.includes('Suất này đã ngừng bán vé online')]).toEqual([null, true]);
      ctrl.verify();
    });

    it('nhả lỗi thì bỏ qua: vẫn màn đóng bán, không báo, không thử lại', async () => {
      const { el, boot, ctrl, settle } = setup();
      await boot(order(), hold(), CLOSED);
      releases(ctrl)[0].error(new ProgressEvent('error'), { status: 0 });
      await settle();
      expect([el.textContent!.includes('Suất này đã ngừng bán vé online'), el.querySelector('app-offline-state'), TestBed.inject(ToastService).toasts(), releases(ctrl)]).toEqual([true, null, [], []]);
    });

    it.each([
      ['lượt giữ đã hết hạn', hold({ status: 'EXPIRED' }), CLOSED],
      ['lượt giữ đã thành chính đơn này', hold({ status: 'CONVERTED', orderId: 'o1' }), CLOSED],
      ['suất còn bán', hold(), SHOW],
    ])('không nhả khi %s', async (_, h, show) => {
      const { boot, ctrl } = setup();
      await boot(order(), h, show);
      expect(releases(ctrl)).toEqual([]);
    });

    it('không nhả khi lượt giữ đã có đơn mới chờ trả', async () => {
      const { boot, getOrder, ctrl, settle } = setup();
      await boot(order(), hold({ status: 'CONVERTED', orderId: 'o2' }), CLOSED);
      getOrder('o2').flush(order({ id: 'o2', status: 'PENDING_PAYMENT' }));
      await settle();
      expect([releases(ctrl), loadHold('s1')?.holdId]).toEqual([[], 'h1']);
    });

    it('không nhả khi hỏi suất bị lỗi mạng', async () => {
      const { settle, getOrder, getHold, ctrl } = setup();
      await settle();
      getOrder().flush(order());
      await settle();
      getHold().flush(hold());
      await settle();
      expect(releases(ctrl)).toEqual([]);
      ctrl.expectOne(SHOWTIME).error(new ProgressEvent('error'), { status: 0 });
      await settle();
      expect([releases(ctrl), loadHold('s1')?.holdId]).toEqual([[], 'h1']);
    });

    it('suất đang có lượt giữ khác: chỉ nhả lượt của đơn này, bản lưu kia để yên', async () => {
      const H2 = { holdId: 'h2', holdToken: 't2', expiresAt: '2026-12-12T11:09:00Z' };
      const { boot, ctrl, settle } = setup();
      saveHold('s1', H2);
      await boot(order(), hold(), CLOSED);
      const rel = releases(ctrl);
      expect(rel.map((r) => r.request.url)).toEqual([`${B}/holds/h1`]);
      rel[0].flush(null);
      await settle();
      expect(loadHold('s1')).toEqual(H2);
    });
  });

  it('hỏi suất bị lỗi mạng thì vẫn cho trả lại', async () => {
    const { settle, getOrder, getHold, ctrl, link } = setup();
    await settle();
    getOrder().flush(order());
    await settle();
    getHold().flush(hold());
    await settle();
    ctrl.expectOne(SHOWTIME).error(new ProgressEvent('error'), { status: 0 });
    await settle();
    expect(link('Thử thanh toán lại')).toBeTruthy();
  });

  it('đơn hết hạn thanh toán', async () => {
    const { el, boot } = setup();
    await boot(order({ status: 'EXPIRED', paymentStatus: null }));
    expect(norm(el.textContent)).toContain('Đơn đã hết hạn thanh toán');
    expect(norm(el.textContent)).toContain('Đơn quá thời gian thanh toán nên đã tự hủy. Chưa có khoản tiền nào bị trừ.');
  });

  it('đơn chưa thất bại thì chuyển', async () => {
    for (const [status, path] of [['PAID', 've'], ['PENDING_PAYMENT', 'xac-nhan']] as const) {
      TestBed.resetTestingModule();
      const { nav, settle, getOrder, ctrl } = setup();
      await settle();
      getOrder().flush(order({ status, paymentStatus: null }));
      await settle();
      expect(nav).toHaveBeenCalledWith(['/don', 'o1', path], { replaceUrl: true });
      ctrl.expectNone((r) => r.url.includes('/holds/'));
    }
  });

  it('đơn đang chuyển thì giữ khung xương', async () => {
    const { el, settle, getOrder } = setup();
    await settle();
    getOrder().flush(order({ status: 'PAID' }));
    await settle();
    expect(el.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(el.querySelector('.fl-card h1')).toBeNull();
  });

  it('lượt giữ đã có đơn mới chờ trả thì về màn 4', async () => {
    const { boot, getOrder, nav, settle } = setup();
    await boot(order(), hold({ status: 'CONVERTED', orderId: 'o2', holdToken: null }));
    getOrder('o2').flush(order({ id: 'o2', status: 'PENDING_PAYMENT', paymentStatus: null, paymentExpiresAt: '2026-12-12T11:12:00Z' }));
    await settle();
    expect(nav).toHaveBeenCalledWith(['/suat', 's1', 'thanh-toan'], { replaceUrl: true });
    expect(loadOrder('o2')?.holdToken).toBe('t1');
    expect(loadHold('s1')?.holdId).toBe('h1');
  });

  it('lượt giữ đã có đơn mới đã trả', async () => {
    const { boot, getOrder, nav, settle } = setup();
    await boot(order(), hold({ status: 'CONVERTED', orderId: 'o2' }));
    getOrder('o2').flush(order({ id: 'o2', status: 'PAID', paymentStatus: null }));
    await settle();
    expect(nav).toHaveBeenCalledWith(['/don', 'o2', 've'], { replaceUrl: true });
  });

  it('lượt giữ đã có đơn mới cũng thất bại', async () => {
    const { boot, getOrder, nav, settle } = setup();
    await boot(order(), hold({ status: 'CONVERTED', orderId: 'o2' }));
    getOrder('o2').flush(order({ id: 'o2' }));
    await settle();
    expect(nav).toHaveBeenCalledWith(['/don', 'o2', 'that-bai'], { replaceUrl: true });
  });

  it('CONVERTED nhưng chính đơn này thì hết giờ', async () => {
    const { el, boot, ctrl } = setup();
    await boot(order(), hold({ status: 'CONVERTED', orderId: 'o1' }));
    ctrl.verify();
    expect(norm(el.textContent)).toContain('Đã hết thời gian giữ ghế.');
    expect(loadHold('s1')).toBeNull();
  });

  it('hết giờ ngay trên trang', async () => {
    const { el, boot, f } = setup();
    await boot();
    expect(norm(el.textContent)).toContain('vẫn được giữ cho bạn');
    f.debugElement.query((d) => d.name === 'cb-hold-timer').triggerEventHandler('expire', undefined);
    await f.whenStable();
    f.detectChanges();
    expect(norm(el.textContent)).toContain('Đã hết thời gian giữ ghế. Ghế F7, F8 đã được nhả cho người khác.');
    expect(loadHold('s1')).toBeNull();
  });

  describe('cb-hold của suất đang là lượt giữ khác', () => {
    const H2 = { holdId: 'h2', holdToken: 't2', expiresAt: '2026-12-12T11:09:00Z' };

    it('không xoá lượt giữ mới của suất khi đơn đang xem thuộc lượt giữ cũ', async () => {
      const { boot } = setup();
      saveHold('s1', H2);
      await boot(order(), hold({ status: 'EXPIRED' }));
      expect(loadHold('s1')).toEqual(H2);
    });

    it('lượt giữ của đơn còn ACTIVE không ghi đè lượt giữ khác còn hạn', async () => {
      const { boot } = setup();
      saveHold('s1', H2);
      await boot();
      expect(loadHold('s1')).toEqual(H2);
    });

    it('hết giờ ngay trên trang không xoá lượt giữ khác', async () => {
      const { boot, f } = setup();
      await boot();
      saveHold('s1', H2);
      f.debugElement.query((d) => d.name === 'cb-hold-timer').triggerEventHandler('expire', undefined);
      await f.whenStable();
      expect(loadHold('s1')).toEqual(H2);
    });
  });

  it('về từ bfcache thì tải lại', async () => {
    const { boot, settle, getOrder } = setup();
    await boot();
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await settle();
    getOrder();
  });

  it('pageshow không phải bfcache thì không tải lại', async () => {
    const { boot, settle, ctrl } = setup();
    await boot();
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
    await settle();
    ctrl.expectNone(() => true);
  });

  it('403 thì không mở được', async () => {
    const { el, settle, getOrder, link } = setup();
    await settle();
    getOrder().flush({ code: 'FORBIDDEN' }, { status: 403, statusText: 'Forbidden' });
    await settle();
    expect(el.textContent).toContain('Không mở được đơn trên trình duyệt này');
    expect(link('Tra cứu vé')!.getAttribute('href')).toBe('/tra-cuu');
  });

  it('mất mạng thì Thử lại gọi lại', async () => {
    const { el, settle, getOrder } = setup();
    await settle();
    getOrder().error(new ProgressEvent('error'), { status: 0 });
    await settle();
    expect(el.querySelector('app-offline-state')).not.toBeNull();
    [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent!.trim() === 'Thử lại')!.click();
    await settle();
    getOrder();
  });

  it('lỗi mạng khi hỏi lượt giữ không xoá lượt giữ đã lưu', async () => {
    saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T11:06:10Z' });
    const { el, settle, getOrder, getHold } = setup();
    await settle();
    getOrder().flush(order());
    await settle();
    getHold().error(new ProgressEvent('error'), { status: 0 });
    await settle();
    expect(el.querySelector('app-offline-state')).not.toBeNull();
    expect(loadHold('s1')).not.toBeNull();
  });

  it('lỗi khác thì báo lỗi có Thử lại', async () => {
    const { el, settle, getOrder } = setup();
    await settle();
    getOrder().flush({ code: 'X' }, { status: 500, statusText: 'err' });
    await settle();
    expect(el.querySelector('.cb-state')).not.toBeNull();
    expect([...el.querySelectorAll('button')].some((b) => b.textContent!.trim() === 'Thử lại')).toBe(true);
  });
});
