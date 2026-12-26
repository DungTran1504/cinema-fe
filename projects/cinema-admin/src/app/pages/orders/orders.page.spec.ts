import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, OrderDetail, OrderPage, ServerClock, ShowtimeView, staffAuthInterceptor, StaffRole } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, flushStart, tokens } from '@cinema/staff/testing';
import { ToastService } from '@cinema/ui';
import { routes } from '../../app.routes';
import { CINEMAS, CINEMAS_URL, flushRap, KEY, TENANT, TENANT_URL } from '../../core/rap.fixture';
import { RapStore } from '../../core/rap.store';
import { PendingRefunds } from '../../shared/pending-refunds';
import { COUNTER, counterOrder, detail, LATE_SHOW, LIST, NOW, order, ORDERS_URL, PAID, pageOf, refunded, SHOWS, uid, vnTime } from './orders.fixture';
import { OrdersPage } from './orders.page';

const SHOWS_URL = '/api/v1/core/admin/showtimes';
const EVERY = 30_000;
const OWN = 'Bạn thấy đơn do mình bán. Muốn xem đơn khác thì tìm đúng mã đơn hoặc số điện thoại.';
const EVERYWHERE = 'Đang tìm ở mọi ngày, mọi cụm bạn được giao. Các bộ lọc bên cạnh tạm không áp dụng.';
/** Chờ quá lúc ô tìm tự gửi. */
const PAUSE = 430;

@Component({ template: '' })
class Blank {}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = 'X') => (r: TestRequest) => r.flush({ code, message: 'x', details: {} }, { status, statusText: 'x' });
const setOnLine = (v: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};
const paramsOf = (r: TestRequest) => Object.fromEntries(r.request.params.keys().map((k) => [k, r.request.params.get(k)]));
const TODAY = { cinemaId: 'c1', from: '2026-12-12', to: '2026-12-12', page: '0', size: '20' };

const refunds = { count: signal(0), reload: vi.fn() };

async function setup(roles: StaffRole[] = ['TENANT_OWNER'], cinemas = CINEMAS) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'don-hang', component: OrdersPage }, { path: '**', component: Blank }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      // Khung cung cấp thật; ở đây chỉ cần số và lời bảo hỏi lại.
      { provide: PendingRefunds, useValue: refunds },
    ],
  });
  refunds.count.set(0);
  refunds.reload.mockClear();
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const location = TestBed.inject(Location);
  const rap = TestBed.inject(RapStore);
  router.setUpLocationChangeListener();
  const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles }));
  await login;
  const load = rap.load();
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush(cinemas);
  await load;

  const root = harness.fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await harness.fixture.whenStable();
    }
  };
  const pause = async () => {
    await new Promise((r) => setTimeout(r, PAUSE));
    await settle();
  };
  /** Lời gọi danh sách còn chờ. */
  const calls = () => ctrl.match((r) => r.url === ORDERS_URL).filter((r) => !r.cancelled);
  const one = () => {
    const list = calls();
    expect(list.map(paramsOf)).toHaveLength(1);
    return list[0];
  };
  const serveShows = async (list: ShowtimeView[] = SHOWS) => {
    const asked = ctrl.match((r) => r.url === SHOWS_URL).filter((r) => !r.cancelled);
    asked.forEach((r) => r.flush(list));
    await settle();
    return asked.map(paramsOf);
  };
  /** Trả lời đúng một lời gọi danh sách, trả về tham số của nó. */
  const reply = async (p: OrderPage = pageOf(LIST)) => {
    const r = one();
    r.flush(p);
    await settle();
    return paramsOf(r);
  };
  const fails = async (act: (r: TestRequest) => void) => {
    act(one());
    await settle();
  };
  const goto = async (url = '/don-hang') => {
    await harness.navigateByUrl(url);
    await settle();
  };
  const boot = async (url?: string, p?: OrderPage) => {
    await goto(url);
    await serveShows();
    return reply(p);
  };
  const beat = async (ms = EVERY) => {
    vi.advanceTimersByTime(ms);
    await settle();
  };
  const chip = (label: string) => $<HTMLSelectElement>(`cb-filter-chip select[aria-label="${label}"]`)!;
  /** "Ngày: Hôm nay*" — dấu * là đang nhấn. */
  const chips = () => $$('cb-filter-chip').map((c) => [...c.querySelectorAll('.cb-chip > span')].map(text).join(' ') + (c.querySelector('.cb-chip')!.getAttribute('aria-pressed') === 'true' ? '*' : ''));
  const pick = async (label: string, option: string) => {
    const el = chip(label);
    const i = [...el.options].findIndex((o) => text(o) === option);
    expect([option, i >= 0, el.disabled]).toEqual([option, true, false]);
    el.selectedIndex = i;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  };
  const box = () => $<HTMLInputElement>('input[aria-label="Tìm đơn"]')!;
  const type = async (value: string) => {
    box().value = value;
    box().dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const enter = async () => {
    box().form!.requestSubmit();
    await settle();
  };
  const rows = () => $$<HTMLTableRowElement>('tbody tr');
  const cells = (i: number) => [...rows()[i].cells].map(text);
  const codes = () => rows().map((r) => text(r.querySelector('.ad-mono')));
  const button = (label: string) => $$<HTMLButtonElement>('button').find((b) => text(b) === label || b.getAttribute('aria-label') === label);
  const press = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled]).toEqual([label, false]);
    b!.focus();
    b!.click();
    await settle();
  };
  const sub = () => text($('.ad-head .ad-sub'));
  const toasts = () => TestBed.inject(ToastService).toasts().map((t) => t.message);
  const go = async (by: 'back' | 'forward') => {
    location[by]();
    await settle();
  };
  /** Trả lời lời gọi đọc đơn của ngăn kéo. */
  const serve = async (d: OrderDetail) => {
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${ORDERS_URL}/${d.order.id}`).flush(d);
    await settle();
  };
  const esc = async () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle();
  };
  /** Hủy đơn đang mở trong ngăn kéo. */
  const refund = async (d: OrderDetail) => {
    await press('Hủy và hoàn tiền');
    const why = $<HTMLTextAreaElement>('.cb-dialog textarea')!;
    why.value = 'Khách đổi suất';
    why.dispatchEvent(new Event('input', { bubbles: true }));
    why.form!.requestSubmit();
    await settle();
    ctrl.expectOne(`${ORDERS_URL}/${d.order.id}/refund`).flush(d);
    await settle();
  };
  return {
    serve, esc, refund, harness, ctrl, router, location, rap, root, $, $$, settle, pause, calls, one, serveShows, reply, fails, goto, boot, beat, chip, chips, pick, box, type, enter, rows, cells, codes, button, press, sub,
    toasts, go,
  };
}

describe('OrdersPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(NOW));
    setOnLine(true);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(navigator, 'onLine');
    document.documentElement.removeAttribute('style');
    document.body.replaceChildren();
  });

  describe('danh sách', () => {
    it('đủ chữ, đủ cột như bản thiết kế', async () => {
      const { boot, $, $$, sub, chips, cells, box, button } = await setup();
      expect(await boot(undefined, pageOf(LIST, 1_286, 2_612))).toEqual(TODAY);
      expect([text($('h1')), sub()]).toEqual(['Đơn hàng', 'Mây Xanh Quận 1 · hôm nay 1.286 đơn, 2.612 vé']);
      expect([box().placeholder, chips()]).toEqual(['Mã đơn hoặc số điện thoại', ['Ngày: Hôm nay*', 'Suất: Tất cả', 'Kênh: Online, Tại quầy', 'Trạng thái: Tất cả']]);
      expect($$('thead th').map(text)).toEqual(['Mã đơn', 'Khách', 'Suất', 'Ghế', 'Kênh', 'Trạng thái', 'Tổng']);
      expect([0, 1, 2].map(cells)).toEqual([
        ['MX7K3Q01lúc 19:04', 'Nguyễn Minh Anh0912 345 678', '19:30 Hành Tinh Cuối Cùng', 'F7, F8', 'Online', 'Đã thanh toán', '190.000\u00a0₫'],
        ['MX7K3Q02lúc 19:13', 'Khách tại quầy', '19:30 Hành Tinh Cuối Cùng', 'G9, G10', 'Tại quầy', 'Đã thanh toán', '190.000\u00a0₫'],
        ['MX7K3Q03lúc 19:06', 'Lê Hoàng Phúc0903 556 120', '20:00 Bóng Đêm Thứ Bảy', 'L4\u00a0(đôi)', 'Online', 'Không giữ được ghế (đã hoàn)', '190.000\u00a0₫'],
      ]);
      expect(text($('.cb-table-foot'))).toContain('1–20 trên 1.286');
      expect(text($('caption'))).toBe('Đơn hàng hôm nay');
      expect(button('Xuất CSV')!.disabled).toBe(false);
      expect(text($('main') ?? $('.dh-list'))).not.toContain(OWN);
    });

    it('đang tải: khung xương, ô tìm và chip dùng được ngay', async () => {
      const { goto, $, $$, box, chip, sub, button } = await setup();
      await goto();
      // chỉ làm mờ dòng cũ, khung xương mờ thêm thì không thấy
      expect($('.dh-body')!.classList.contains('is-busy')).toBe(false);
      expect($$('tbody cb-skeleton').length).toBeGreaterThan(0);
      expect([box().disabled, chip('Kênh').disabled, sub(), button('Xuất CSV')!.disabled]).toEqual([false, false, 'Mây Xanh Quận 1 · hôm nay', true]);
    });

    it('danh sách trống: nói rõ, xóa được bộ lọc', async () => {
      const { boot, reply, $, press, button, router, chips } = await setup();
      await boot('/don-hang?kenh=quay&tt=da-huy&ngay=hom-qua', pageOf([], 0, 0));
      expect(text($('.cb-state__title'))).toBe('Không có đơn nào khớp bộ lọc');
      expect([button('Xuất CSV')!.disabled, $('.cb-table-foot')]).toEqual([true, null]);
      await press('Xóa bộ lọc');
      expect([router.url, await reply(pageOf([], 0, 0))]).toEqual(['/don-hang', TODAY]);
      expect(chips()[3]).toBe('Trạng thái: Tất cả');
      // không lọc gì thì không còn gì để xóa
      expect(button('Xóa bộ lọc')).toBeUndefined();
    });

    it('lỗi lần đầu: Thử lại được, bộ lọc vẫn dùng được', async () => {
      const { goto, serveShows, fails, $, press, reply, codes, box } = await setup();
      await goto();
      await serveShows();
      await fails(refuse(503));
      expect([text($('.cb-state__title')), box().disabled]).toEqual(['Không tải được dữ liệu', false]);
      await press('Thử lại');
      await reply();
      expect(codes()).toHaveLength(3);
    });

    it('không có quyền ở cụm này: nói rõ, không để lại đơn cũ', async () => {
      const { boot, beat, fails, $, rows } = await setup(['CINEMA_MANAGER']);
      await boot();
      await beat();
      await fails(refuse(403, 'FORBIDDEN'));
      expect([rows().length, text($('.cb-state')).includes('chưa được cấp quyền xem đơn hàng')]).toEqual([0, true]);
    });

    it('mất mạng giữ dữ liệu cũ, khóa nút xuất; có mạng thì tự hỏi lại', async () => {
      const { boot, one, settle, $, codes, button, reply } = await setup();
      await boot();
      setOnLine(false);
      await settle();
      lose(one());
      await settle();
      expect([text($('app-stale-banner')).includes('bản lúc 19:14'), codes().length, button('Xuất CSV')!.disabled]).toEqual([true, 3, true]);
      setOnLine(true);
      await settle();
      await reply(pageOf([PAID]));
      expect([$('app-stale-banner'), codes(), button('Xuất CSV')!.disabled]).toEqual([null, ['MX7K3Q01'], false]);
    });

    it('rạp chưa có cụm nào', async () => {
      const { goto, $, calls, ctrl } = await setup(undefined, []);
      await goto();
      expect([text($('.cb-state__title')), calls().length, ctrl.match(() => true).length]).toEqual(['Rạp chưa có cụm nào', 0, 0]);
    });
  });

  describe('bộ lọc ở địa chỉ', () => {
    it('mở link có đủ bộ lọc: lời gọi và chip đúng', async () => {
      const { boot, chips, sub, router } = await setup();
      const url = '/don-hang?ngay=hom-qua&kenh=quay&tt=dang-hoan&trang=2';
      expect(await boot(url, pageOf([PAID], 21))).toEqual({
        cinemaId: 'c1', from: '2026-12-11', to: '2026-12-11', channel: 'COUNTER', status: 'PAID_NO_SEAT,REFUND_PENDING', page: '1', size: '20',
      });
      expect(chips()).toEqual(['Ngày: Hôm qua*', 'Suất: Tất cả', 'Kênh: Tại quầy*', 'Trạng thái: Đang hoàn tiền*']);
      expect([sub(), router.url]).toEqual(['Mây Xanh Quận 1 · hôm qua 21 đơn, 42 vé', url]);
    });

    it('giá trị lạ về mặc định, không sửa địa chỉ, không hỏi thêm', async () => {
      const { boot, chips, router, calls } = await setup();
      const url = '/don-hang?ngay=mai&suat=x&kenh=web&tt=PAID&trang=0&don=1';
      expect(await boot(url)).toEqual(TODAY);
      expect([chips()[0], router.url, calls().length]).toEqual(['Ngày: Hôm nay*', url, 0]);
    });

    it('đổi chip: địa chỉ và lời gọi đúng, về trang 1, bỏ đơn đang mở', async () => {
      const { boot, reply, pick, router } = await setup();
      await boot(`/don-hang?trang=2&don=${uid(1)}`, pageOf([PAID], 21));
      await pick('Kênh', 'Online');
      expect([router.url, await reply()]).toEqual(['/don-hang?kenh=online', { ...TODAY, channel: 'ONLINE' }]);
      await pick('Trạng thái', 'Đã hoàn tiền');
      expect([router.url, await reply()]).toEqual(['/don-hang?kenh=online&tt=da-hoan', { ...TODAY, channel: 'ONLINE', status: 'REFUNDED', noSeat: 'false' }]);
      await pick('Kênh', 'Online, Tại quầy');
      await reply();
      await pick('Ngày', '7 ngày qua');
      expect([router.url, await reply()]).toEqual(['/don-hang?tt=da-hoan&ngay=7-ngay', { ...TODAY, from: '2026-12-06', status: 'REFUNDED', noSeat: 'false' }]);
      await pick('Trạng thái', 'Không giữ được ghế');
      expect(await reply()).toEqual({ ...TODAY, from: '2026-12-06', noSeat: 'true' });
      await pick('Ngày', 'Mọi ngày');
      expect(await reply()).toEqual({ cinemaId: 'c1', noSeat: 'true', page: '0', size: '20' });
    });

    it('Back trả bộ lọc trước, Forward đi tới', async () => {
      const { boot, reply, pick, go, chips, router } = await setup();
      await boot();
      await pick('Kênh', 'Online');
      await reply();
      await pick('Trạng thái', 'Hết hạn');
      await reply();
      await go('back');
      expect([router.url, chips().slice(2), await reply()]).toEqual(['/don-hang?kenh=online', ['Kênh: Online*', 'Trạng thái: Tất cả'], { ...TODAY, channel: 'ONLINE' }]);
      await go('back');
      expect([router.url, await reply()]).toEqual(['/don-hang', TODAY]);
      await go('forward');
      await reply();
      await go('forward');
      expect([chips().slice(2), await reply()]).toEqual([['Kênh: Online*', 'Trạng thái: Hết hạn*'], { ...TODAY, channel: 'ONLINE', status: 'EXPIRED' }]);
    });

    it('phản hồi của bộ lọc cũ về muộn không đè', async () => {
      const { boot, pick, codes, settle, ctrl } = await setup();
      await boot();
      await pick('Kênh', 'Online');
      const [old] = ctrl.match((r) => r.url === ORDERS_URL);
      await pick('Kênh', 'Tại quầy');
      old.flush(pageOf([PAID]));
      await settle();
      expect(codes().join('')).toBe('');
      await pick('Kênh', 'Online');
      const [counter, online] = ctrl.match((r) => r.url === ORDERS_URL);
      online.flush(pageOf([PAID]));
      await settle();
      counter.flush(pageOf([COUNTER]));
      await settle();
      expect(codes()).toEqual(['MX7K3Q01']);
    });

    it('chip Suất: suất của ngày đang lọc; chọn thì bỏ ngày khi hỏi, đổi ngày thì bỏ suất', async () => {
      const { goto, serveShows, reply, pick, chip, chips, router, sub } = await setup();
      await goto();
      expect(await serveShows()).toEqual([{ cinemaId: 'c1', date: '2026-12-12' }]);
      await reply();
      expect([...chip('Suất').options].map(text)).toEqual(['Tất cả', '19:30 Hành Tinh Cuối Cùng · Phòng 3', '21:45 Mùa Hè Ở Phố Cũ · Phòng 1']);
      await pick('Suất', '21:45 Mùa Hè Ở Phố Cũ · Phòng 1');
      expect(await reply(pageOf([PAID], 5, 8))).toEqual({ cinemaId: 'c1', showtimeId: LATE_SHOW, page: '0', size: '20' });
      expect([chips().slice(0, 2), sub()]).toEqual([['Ngày: Hôm nay', 'Suất: 21:45 Mùa Hè Ở Phố Cũ · Phòng 1*'], 'Mây Xanh Quận 1 · suất 21:45 ngày 12/12 · 5 đơn, 8 vé']);
      await pick('Ngày', 'Hôm qua');
      expect(router.url).toBe('/don-hang?ngay=hom-qua');
      expect(await serveShows([])).toEqual([{ cinemaId: 'c1', date: '2026-12-11' }]);
      expect(await reply()).toEqual({ ...TODAY, from: '2026-12-11', to: '2026-12-11' });
      expect([...chip('Suất').options].map(text)).toEqual(['Tất cả']);
    });

    it('danh sách suất tải lỗi: đơn vẫn hiện, hỏi lại theo nhịp của danh sách đơn', async () => {
      const { goto, ctrl, reply, settle, beat, serveShows, codes, chip } = await setup();
      await goto();
      await reply();
      refuse(503)(ctrl.expectOne((r) => r.url === SHOWS_URL));
      await settle();
      expect([codes().length, chip('Suất').options.length]).toEqual([3, 1]);
      await beat();
      await reply();
      expect(await serveShows()).toHaveLength(1);
      expect(chip('Suất').options).toHaveLength(3);
      await beat();
      await reply();
      expect(await serveShows()).toEqual([]);
    });

    it('link tới suất của ngày khác: chip vẫn ghi tên suất, bỏ được', async () => {
      const { goto, serveShows, reply, chip, chips, pick, router } = await setup();
      const old = uid(950);
      await goto(`/don-hang?suat=${old}`);
      await serveShows();
      // chưa có đơn để biết tên suất
      expect([chips()[1], chip('Suất').value]).toEqual(['Suất: Đã chọn*', old]);
      await reply(pageOf([order(1, { showtime: { id: old, startsAt: vnTime('10:00', '2026-12-10') } })]));
      expect(chips()[1]).toBe('Suất: 10:00 Hành Tinh Cuối Cùng · Phòng 3*');
      // lọc thêm mà ra trống thì vẫn nhớ tên
      await pick('Kênh', 'Online');
      await reply(pageOf([]));
      expect(chips()[1]).toBe('Suất: 10:00 Hành Tinh Cuối Cùng · Phòng 3*');
      await pick('Suất', 'Tất cả');
      expect([router.url, await reply()]).toEqual(['/don-hang?kenh=online', { ...TODAY, channel: 'ONLINE' }]);
    });

    it('Chọn ngày…: hiện ô ngày, nhận ngày hợp lệ, chip ghi ngày đó', async () => {
      const { boot, reply, pick, chip, chips, $, calls, router, settle, sub } = await setup();
      await boot();
      const box = () => $<HTMLInputElement>('input[type="date"]');
      const choose = async (v: string) => {
        box()!.value = v;
        box()!.dispatchEvent(new Event('change', { bubbles: true }));
        await settle();
      };
      expect(box()).toBeNull();
      await pick('Ngày', 'Chọn ngày…');
      expect([box()!.getAttribute('aria-label'), box()!.max, document.activeElement === box()]).toEqual(['Chọn ngày', '2026-12-12', true]);
      // chip chưa đổi, chưa hỏi gì
      expect([chips()[0], chip('Ngày').value, calls().length]).toEqual(['Ngày: Hôm nay*', '', 0]);
      // gõ năm dở dang, hoặc ngày chưa tới
      await choose('0002-12-05');
      await choose('2026-12-13');
      expect([router.url, calls().length]).toEqual(['/don-hang', 0]);
      await choose('2026-12-05');
      expect([router.url, await reply()]).toEqual(['/don-hang?ngay=2026-12-05', { ...TODAY, from: '2026-12-05', to: '2026-12-05' }]);
      expect([chips()[0], sub()]).toEqual(['Ngày: 05/12/2026*', 'Mây Xanh Quận 1 · ngày 05/12/2026 · 3 đơn, 6 vé']);
      box()!.dispatchEvent(new FocusEvent('blur'));
      await settle();
      expect(box()).toBeNull();
      // chọn lại đúng hôm nay thì là Hôm nay, qua ngày mới còn tự đi theo
      await pick('Ngày', 'Chọn ngày…');
      expect(box()!.value).toBe('2026-12-05');
      await choose('2026-12-12');
      expect([router.url, chips()[0]]).toEqual(['/don-hang', 'Ngày: Hôm nay*']);
    });

    it('ô ngày: Esc hoặc Enter thì đóng và trả focus về chip', async () => {
      const { boot, pick, chip, $, settle } = await setup();
      await boot();
      for (const key of ['Escape', 'Enter']) {
        await pick('Ngày', 'Chọn ngày…');
        $('input[type="date"]')!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await settle();
        expect([$('input[type="date"]'), document.activeElement === chip('Ngày')]).toEqual([null, true]);
      }
    });

    it('qua nửa đêm giờ Việt Nam: Hôm nay sang ngày mới, ngày đã chọn thì giữ', async () => {
      vi.setSystemTime(new Date('2026-12-12T16:59:40Z')); // 23:59:40
      const { boot, beat, reply, calls, serveShows, cells, goto } = await setup();
      await boot('/don-hang?trang=2', pageOf([PAID], 21));
      expect(cells(0)[0]).toBe('MX7K3Q01lúc 19:04');
      await beat();
      expect(await serveShows([])).toEqual([{ cinemaId: 'c1', date: '2026-12-13' }]);
      const next = { ...TODAY, from: '2026-12-13', to: '2026-12-13' };
      // hôm nay chưa có đơn nào nên trang 2 không còn
      expect(await reply(pageOf([], 0))).toEqual({ ...next, page: '1' });
      expect(await reply(pageOf([]))).toEqual(next);
      await goto('/don-hang?ngay=2026-12-12');
      await serveShows();
      await reply();
      expect(cells(0)[0]).toBe('MX7K3Q01lúc 19:04, 12/12');
      await beat(24 * 3600_000);
      expect(calls().map((r) => paramsOf(r)['from'])).toEqual(['2026-12-12']);
    });

    it('máy chạy sai giờ: "hôm nay" theo giờ server', async () => {
      const { boot } = await setup();
      TestBed.inject(ServerClock).observe('Fri, 11 Dec 2026 05:00:00 GMT');
      expect(await boot()).toEqual({ ...TODAY, from: '2026-12-11', to: '2026-12-11' });
    });
  });

  describe('đổi cụm ở thanh trên', () => {
    it('về trang 1, bỏ suất và đơn đang mở, giữ bộ lọc khác; không hỏi nhầm suất cũ ở cụm mới', async () => {
      const { boot, rap, settle, ctrl, router, reply, sub, serveShows } = await setup();
      await boot(`/don-hang?kenh=quay&suat=${uid(900)}&trang=2&don=${uid(1)}`, pageOf([COUNTER], 21));
      rap.selectCinema('c2');
      await settle();
      const asked = ctrl.match((r) => r.url === ORDERS_URL);
      expect(asked.map(paramsOf)).toEqual([{ ...TODAY, cinemaId: 'c2', channel: 'COUNTER' }]);
      asked[0].flush(pageOf([], 0));
      await settle();
      expect([router.url, sub()]).toEqual(['/don-hang?kenh=quay', 'Mây Xanh Thủ Đức · hôm nay 0 đơn, 0 vé']);
      expect(await serveShows([])).toEqual([{ cinemaId: 'c2', date: '2026-12-12' }]);
      rap.selectCinema('c1');
      await settle();
      expect(await reply()).toEqual({ ...TODAY, channel: 'COUNTER' });
    });

    it('không để lại đơn của cụm cũ trong lúc tải', async () => {
      const { boot, rap, settle, codes, $$ } = await setup();
      await boot();
      rap.selectCinema('c2');
      await settle();
      expect([codes().join(''), $$('tbody cb-skeleton').length > 0]).toEqual(['', true]);
    });
  });

  describe('tìm', () => {
    it('tìm mã đơn thì không gửi ngày và cụm', async () => {
      const { boot, type, enter, reply, router, sub, chips, chip, $, cells } = await setup();
      await boot('/don-hang?ngay=hom-qua&kenh=quay&tt=da-huy');
      await type(' ABCD2345 ');
      await enter();
      const far = order(7, { cinemaId: 'c2', createdAt: vnTime('09:00', '2026-12-01'), showtime: { cinemaName: 'Mây Xanh Thủ Đức', startsAt: vnTime('10:00', '2026-12-02') } });
      expect(await reply(pageOf([far, PAID]))).toEqual({ q: 'ABCD2345', page: '0', size: '20' });
      expect(router.url).toBe('/don-hang?ngay=hom-qua&kenh=quay&tt=da-huy&tim=ABCD2345');
      expect(sub()).toBe('Kết quả cho “ABCD2345” · 2 đơn');
      // thấy rõ đang tìm ở mọi nơi, và các chip không áp dụng
      expect(text($('[role="status"]'))).toBe(`${EVERYWHERE}`);
      expect(chips()).toEqual(['Ngày: Mọi ngày', 'Suất: Tất cả', 'Kênh: Online, Tại quầy', 'Trạng thái: Tất cả']);
      expect(['Ngày', 'Suất', 'Kênh', 'Trạng thái'].map((c) => chip(c).disabled)).toEqual([true, true, true, true]);
      expect([cells(0)[0], cells(0)[2], cells(1)[2]]).toEqual(['MX7K3Q07lúc 09:00, 01/12', '10:00 Hành Tinh Cuối CùngT4 · 02/12 · Mây Xanh Thủ Đức', '19:30 Hành Tinh Cuối Cùng']);
    });

    it('bỏ tìm thì về bộ lọc trước khi tìm, focus về ô tìm', async () => {
      const { boot, reply, press, router, box, chips, $ } = await setup();
      await boot('/don-hang?ngay=hom-qua&kenh=quay&tim=0912345678&trang=2', pageOf([PAID], 21));
      expect(box().value).toBe('0912345678');
      await press('Bỏ tìm');
      expect([router.url, box().value, document.activeElement === box(), $('[role="status"]')]).toEqual(['/don-hang?ngay=hom-qua&kenh=quay', '', true, null]);
      expect(await reply()).toEqual({ ...TODAY, from: '2026-12-11', to: '2026-12-11', channel: 'COUNTER' });
      expect(chips()[2]).toBe('Kênh: Tại quầy*');
    });

    it('gõ nhanh: một lời gọi sau khi ngừng gõ; Enter gửi ngay và không gửi lại', async () => {
      const { boot, type, pause, enter, reply, calls, router } = await setup();
      await boot();
      for (const v of ['0', '09', '091', '0912 345 678']) await type(v);
      expect(calls()).toHaveLength(0);
      await pause();
      expect(await reply()).toMatchObject({ q: '0912 345 678' });
      await type('ABCD2345');
      await enter();
      expect(await reply()).toMatchObject({ q: 'ABCD2345' });
      await pause();
      expect([calls().length, router.url]).toEqual([0, '/don-hang?tim=ABCD2345']);
      // Enter lần nữa là hỏi lại
      await enter();
      expect(await reply()).toMatchObject({ q: 'ABCD2345' });
    });

    it('chờ tính từ phím cuối: gõ chậm mà chưa ngừng thì chưa gửi', async () => {
      const { boot, type, pause, reply, calls } = await setup();
      await boot();
      for (const v of ['A', 'AB', 'ABC']) {
        await type(v);
        await new Promise((r) => setTimeout(r, 250));
      }
      expect(calls()).toHaveLength(0);
      await pause();
      expect(await reply()).toMatchObject({ q: 'ABC' });
    });

    it('gõ rồi xóa hết, hoặc chỉ gõ khoảng trắng: không tìm', async () => {
      const { boot, type, pause, calls, router } = await setup();
      await boot();
      await type('A');
      await type('   ');
      await pause();
      expect([calls().length, router.url]).toEqual([0, '/don-hang']);
    });

    it('nhiều lần tìm chỉ là một bước lịch sử: Back về danh sách trước khi tìm, ô tìm trống', async () => {
      const { boot, type, enter, reply, go, router, box } = await setup();
      await boot('/don-hang?kenh=quay');
      for (const v of ['AAAA2222', 'BBBB3333']) {
        await type(v);
        await enter();
        await reply();
      }
      await go('back');
      expect([router.url, box().value, await reply()]).toEqual(['/don-hang?kenh=quay', '', { ...TODAY, channel: 'COUNTER' }]);
      await go('forward');
      expect([box().value, await reply()]).toEqual(['BBBB3333', { q: 'BBBB3333', page: '0', size: '20' }]);
    });

    it('chữ đang gõ thêm không bị kết quả hay địa chỉ đè', async () => {
      const { boot, type, pause, reply, box } = await setup();
      await boot();
      await type('0912 ');
      await pause();
      expect(box().value).toBe('0912 ');
      await type('0912 3');
      await reply(pageOf([]));
      expect(box().value).toBe('0912 3');
      await pause();
      expect(await reply()).toMatchObject({ q: '0912 3' });
    });

    it('không thấy đơn: dặn gõ đủ mã hoặc số', async () => {
      const { boot, $, button } = await setup();
      await boot('/don-hang?tim=0912', pageOf([], 0));
      expect(text($('.cb-state__title'))).toBe('Không tìm thấy đơn nào');
      expect(text($('.cb-state__desc'))).toBe('Bạn gõ đủ mã đơn, mã vé hoặc số điện thoại nhé. Đơn ở cụm bạn không được giao thì không hiện.');
      expect(button('Xóa bộ lọc')).toBeUndefined();
    });

    it('gõ dở rồi mở ngay một đơn: ngăn kéo không tự đóng, chữ đang gõ còn, Enter là tìm', async () => {
      const { boot, type, pause, enter, reply, rows, settle, router, box, calls } = await setup();
      await boot();
      await type('0912');
      rows()[1].click();
      await settle();
      const url = `/don-hang?don=${uid(2)}`;
      expect(router.url).toBe(url);
      await pause();
      expect([router.url, box().value, calls().length]).toEqual([url, '0912', 0]);
      await enter();
      expect([await reply(), router.url]).toEqual([{ q: '0912', page: '0', size: '20' }, '/don-hang?tim=0912']);
    });

    it('rời trang lúc chữ chưa gửi: không bị kéo về', async () => {
      const { boot, type, goto, pause, router, calls } = await setup();
      await boot();
      await type('ABCD2345');
      await goto('/khac');
      await pause();
      expect([router.url, calls().length]).toEqual(['/khac', 0]);
    });
  });

  describe('trang', () => {
    const PAGE2 = [order(21), order(22)];

    it('đổi trang: giữ dòng cũ tới khi trang mới về, focus còn ở nút trang', async () => {
      const { boot, press, codes, button, router, reply, $ } = await setup();
      await boot(undefined, pageOf(LIST, 45));
      await press('2');
      expect([router.url, codes().length, $('.dh-body')!.getAttribute('aria-busy'), $('.dh-body')!.classList.contains('is-busy')]).toEqual(['/don-hang?trang=2', 3, 'true', true]);
      expect([document.activeElement === button('2'), button('2')!.getAttribute('aria-current')]).toEqual([true, 'page']);
      expect(await reply(pageOf(PAGE2, 45))).toEqual({ ...TODAY, page: '1' });
      expect([codes(), $('.dh-body')!.getAttribute('aria-busy'), document.activeElement === button('2')]).toEqual([['MX7K3Q21', 'MX7K3Q22'], null, true]);
      expect(text($('.cb-table-foot'))).toContain('21–40 trên 45');
      await press('Trang trước');
      expect([router.url, await reply()]).toEqual(['/don-hang', TODAY]);
    });

    it('đổi bộ lọc thì không giữ dòng cũ', async () => {
      const { boot, pick, codes } = await setup();
      await boot();
      await pick('Kênh', 'Online');
      expect(codes().join('')).toBe('');
    });

    it('trang vượt cuối: tự về trang cuối, không thêm bước lịch sử, không nháy câu trống', async () => {
      const { goto, boot, reply, go, router, $, codes } = await setup();
      await goto('/truoc');
      await boot('/don-hang?trang=9', pageOf([], 45));
      expect([router.url, $('.cb-state__title')]).toEqual(['/don-hang?trang=3', null]);
      expect(await reply(pageOf(PAGE2, 45))).toEqual({ ...TODAY, page: '2' });
      expect(codes()).toEqual(['MX7K3Q21', 'MX7K3Q22']);
      await go('back');
      expect(router.url).toBe('/truoc');
    });

    it('server cứ trả trang rỗng thì dừng ở trang 1, không lặp mãi', async () => {
      const { boot, reply, router, calls } = await setup();
      await boot('/don-hang?trang=3', pageOf([], 1_000));
      await reply(pageOf([], 1_000));
      await reply(pageOf([], 1_000));
      expect([router.url, calls().length]).toEqual(['/don-hang', 0]);
    });

    it('đổi trang lúc mất mạng: báo lỗi, không để dòng của trang khác', async () => {
      const { boot, press, fails, $, rows, reply, codes } = await setup();
      await boot(undefined, pageOf(LIST, 45));
      await press('2');
      await fails(lose);
      expect([text($('.cb-state__title')), rows().length]).toEqual(['Mất kết nối mạng', 0]);
      await press('Thử lại');
      await reply(pageOf(PAGE2, 45));
      expect(codes()).toEqual(['MX7K3Q21', 'MX7K3Q22']);
    });
  });

  describe('dòng', () => {
    it('bấm dòng, hoặc Enter, chỉ đổi ?don=; dòng đang mở được đánh dấu; Back thì thôi', async () => {
      const { boot, rows, settle, router, calls, go } = await setup();
      await boot('/don-hang?kenh=online&trang=2', pageOf(LIST, 45));
      const marks = () => rows().map((r) => r.getAttribute('aria-selected'));
      expect(marks()).toEqual([null, null, null]);
      rows()[1].click();
      await settle();
      expect([router.url, marks(), calls().length]).toEqual([`/don-hang?kenh=online&trang=2&don=${uid(2)}`, ['false', 'true', 'false'], 0]);
      rows()[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      await settle();
      expect(marks()).toEqual(['false', 'false', 'true']);
      await go('back');
      await go('back');
      expect([marks(), calls().length]).toEqual([[null, null, null], 0]);
    });

    it('tự hỏi lại mỗi 30 giây: giữ trang, focus, dòng đang mở, ô đang gõ; đơn mới lên đầu', async () => {
      const { boot, beat, reply, rows, codes, router, type, box } = await setup();
      const url = `/don-hang?trang=2&don=${uid(1)}`;
      await boot(url, pageOf(LIST, 45));
      rows()[1].focus();
      const focused = rows()[1];
      await type('AB');
      focused.focus();
      await beat();
      expect(await reply(pageOf([counterOrder(9), PAID, COUNTER], 46))).toEqual({ ...TODAY, page: '1' });
      expect([codes(), router.url, box().value]).toEqual([['MX7K3Q09', 'MX7K3Q01', 'MX7K3Q02'], url, 'AB']);
      expect([document.activeElement === focused, rows().map((r) => r.getAttribute('aria-selected'))]).toEqual([true, ['false', 'true', 'false']]);
    });

    it('rời trang thì thôi hỏi', async () => {
      const { boot, goto, beat, ctrl } = await setup();
      await boot();
      await goto('/khac');
      expect(vi.getTimerCount()).toBe(0);
      await beat();
      ctrl.verify();
    });
  });

  describe('ngăn kéo đơn', () => {
    const drawer = (t: Awaited<ReturnType<typeof setup>>) => t.$('.cb-drawer');

    it('bấm dòng thì mở; Esc xóa don khỏi địa chỉ, giữ bộ lọc, trả focus về dòng', async () => {
      const t = await setup();
      await t.boot('/don-hang?kenh=online');
      t.rows()[1].focus();
      t.rows()[1].click();
      await t.settle();
      await t.serve(detail(COUNTER));
      expect([t.router.url, text(t.$('.cb-drawer__title'))]).toEqual([`/don-hang?kenh=online&don=${uid(2)}`, 'Đơn MX7K3Q02']);
      await t.esc();
      expect([drawer(t), t.router.url, document.activeElement === t.rows()[1]]).toEqual([null, '/don-hang?kenh=online', true]);
      // đóng không thêm bước lịch sử: Back không mở lại đơn vừa đóng
      await t.go('back');
      expect([drawer(t), t.router.url.includes('don=')]).toEqual([null, false]);
    });

    it('mở từ link: đơn có trong trang thì đóng xong focus về dòng của nó', async () => {
      const t = await setup();
      await t.boot(`/don-hang?don=${uid(3)}`);
      await t.serve(detail(LIST[2]));
      await t.press('Đóng');
      expect([drawer(t), t.router.url, document.activeElement === t.rows()[2]]).toEqual([null, '/don-hang', true]);
    });

    it('mở từ link tới đơn không nằm trong trang đang xem, ở cụm khác: vẫn mở; đóng thì focus về ô tìm', async () => {
      const t = await setup();
      await t.boot(`/don-hang?tt=da-huy&don=${uid(77)}`, pageOf([], 0, 0));
      await t.serve(detail(order(77, { cinemaId: 'c2' })));
      expect(text(t.$('.cb-drawer__title'))).toBe('Đơn MX7K3Q77');
      await t.esc();
      expect([drawer(t), t.router.url, document.activeElement === t.box()]).toEqual([null, '/don-hang?tt=da-huy', true]);
    });

    it('danh sách lỗi thì đơn trong link vẫn mở được', async () => {
      const t = await setup();
      await t.goto(`/don-hang?don=${uid(1)}`);
      await t.fails(refuse(503));
      await t.serve(detail(PAID));
      expect(text(t.$('.cb-drawer__title'))).toBe('Đơn MX7K3Q01');
    });

    it('Back đóng ngăn kéo và trả focus về dòng; sang đơn khác bằng địa chỉ thì hiện đơn đó', async () => {
      const t = await setup();
      await t.boot();
      t.rows()[0].focus();
      t.rows()[0].click();
      await t.settle();
      await t.serve(detail(PAID));
      await t.go('back');
      expect([drawer(t), document.activeElement === t.rows()[0]]).toEqual([null, true]);
      await t.goto(`/don-hang?don=${uid(1)}`);
      await t.serve(detail(PAID));
      await t.goto(`/don-hang?don=${uid(2)}`);
      await t.serve(detail(COUNTER));
      expect([t.$$('.cb-drawer').length, text(t.$('.cb-drawer__title')), t.$('.cb-drawer')!.contains(document.activeElement)]).toEqual([1, 'Đơn MX7K3Q02', true]);
    });

    it('lời dặn trả tiền của đơn này không theo sang đơn khác', async () => {
      const t = await setup();
      await t.boot(`/don-hang?don=${uid(2)}`);
      await t.serve(detail(COUNTER));
      await t.refund(refunded(detail(COUNTER), 'Thu ngân · Khách đổi suất'));
      expect(text(t.$('.od-notice'))).toContain('Bây giờ bạn trả khách');
      await t.goto(`/don-hang?don=${uid(9)}`);
      await t.serve(detail(counterOrder(9)));
      expect([text(t.$('.cb-drawer__title')), t.$('.od-notice')]).toEqual(['Đơn MX7K3Q09', null]);
    });

    it('hủy xong: danh sách và số đếm ở menu tải lại; dòng biến mất vì đang lọc thì ngăn kéo vẫn mở, đóng thì focus về ô tìm', async () => {
      const t = await setup();
      await t.boot(`/don-hang?tt=da-thanh-toan`, pageOf([PAID, COUNTER]));
      t.rows()[1].focus();
      t.rows()[1].click();
      await t.settle();
      await t.serve(detail(COUNTER));
      expect([t.calls().length, refunds.reload.mock.calls.length]).toEqual([0, 0]);
      await t.refund(refunded(detail(COUNTER), 'Thu ngân · Khách đổi suất'));
      expect(refunds.reload).toHaveBeenCalledTimes(1);
      await t.reply(pageOf([PAID]));
      expect([t.codes(), text(t.$('.cb-drawer .cb-badge')), t.router.url.includes(`don=${uid(2)}`)]).toEqual([['MX7K3Q01'], 'Đã hoàn tiền', true]);
      expect(text(t.$('.od-notice'))).toBe('Đã hủy đơn. Bây giờ bạn trả khách 190.000\u00a0₫ tiền mặt.');
      await t.esc();
      expect([drawer(t), document.activeElement === t.box()]).toEqual([null, true]);
    });
  });

  describe('dòng nhắc đơn chờ hoàn tiền', () => {
    const line = (t: Awaited<ReturnType<typeof setup>>) => text(t.$('.dh-refunds'));

    it('có đơn chờ hoàn: nhắc và dẫn tới mọi ngày; đang xem đúng các đơn đó thì thôi', async () => {
      const t = await setup(['CINEMA_MANAGER']);
      await t.boot();
      expect(line(t)).toBe('');
      refunds.count.set(3);
      await t.settle();
      expect([line(t), t.$('.dh-refunds a')!.getAttribute('href')]).toEqual(['3 đơn đang chờ hoàn tiền · Xem', '/don-hang?tt=dang-hoan&ngay=moi-ngay']);
      t.$('.dh-refunds a')!.click();
      await t.settle();
      expect(await t.reply()).toEqual({ cinemaId: 'c1', status: 'PAID_NO_SEAT,REFUND_PENDING', page: '0', size: '20' });
      expect(line(t)).toBe('');
      // chỉ còn hôm nay thì chưa đủ các đơn đó
      await t.pick('Ngày', 'Hôm nay');
      expect(line(t)).toBe('3 đơn đang chờ hoàn tiền · Xem');
    });

    it('đang lọc kênh, suất hay trang sau mà bấm Xem thì bỏ các lọc đó', async () => {
      const t = await setup();
      refunds.count.set(1);
      await t.boot('/don-hang?kenh=quay&trang=2', pageOf(LIST, 45));
      t.$('.dh-refunds a')!.click();
      await t.settle();
      expect(t.router.url).toBe('/don-hang?tt=dang-hoan&ngay=moi-ngay');
    });

    it('đang tìm thì không chen thêm dòng này', async () => {
      const t = await setup();
      refunds.count.set(1);
      await t.boot('/don-hang?tim=ABCD2345');
      expect(line(t)).toBe('');
    });
  });

  describe('theo vai trò', () => {
    it('thu ngân: không có Xuất CSV, có câu nhắc chỉ thấy đơn của mình; đang tìm thì thay bằng câu tìm', async () => {
      const { boot, button, $, type, enter, reply } = await setup(['CASHIER']);
      expect(await boot(undefined, pageOf([COUNTER]))).toEqual(TODAY);
      expect([button('Xuất CSV'), text($('.dh-note'))]).toEqual([undefined, OWN]);
      await type('ABCD2345');
      await enter();
      await reply();
      expect(text($('.dh-list'))).not.toContain(OWN);
      expect(text($('.dh-list'))).toContain(EVERYWHERE);
    });

    it('quản lý: không có Xuất CSV, không có câu nhắc', async () => {
      const { boot, button, root } = await setup(['CINEMA_MANAGER']);
      await boot();
      expect([button('Xuất CSV'), text(root).includes(OWN)]).toEqual([undefined, false]);
    });
  });

  describe('Xuất CSV', () => {
    const many = (n: number, from = 1) => Array.from({ length: n }, (_, i) => order(from + i, { createdAt: new Date(Date.parse(vnTime('19:00')) - (from + i) * 1000).toISOString() }));
    /** Bắt file tải về: [tên, nội dung]. */
    const downloads = () => {
      const files: [string, Promise<string>][] = [];
      let blob: Blob;
      URL.createObjectURL = vi.fn((b: Blob) => ((blob = b), 'blob:x'));
      URL.revokeObjectURL = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
        files.push([this.download, blob.text()]);
      });
      return files;
    };
    const exporting = (t: Awaited<ReturnType<typeof setup>>) => t.$$<HTMLButtonElement>('.ad-head button').at(-1)!;

    it('theo đúng bộ lọc, từng trang 100 đơn; đang xuất thì khóa nút và có tiến độ', async () => {
      const t = await setup();
      const files = downloads();
      await t.boot('/don-hang?ngay=hom-qua&kenh=online&trang=2', pageOf(LIST, 150));
      await t.press('Xuất CSV');
      const asked = { ...TODAY, from: '2026-12-11', to: '2026-12-11', channel: 'ONLINE', size: '100' };
      expect([exporting(t).disabled, text(exporting(t))]).toEqual([true, 'Đang xuất…']);
      expect(await t.reply(pageOf(many(100), 150))).toEqual(asked);
      expect([exporting(t).disabled, text(exporting(t))]).toEqual([true, 'Đang xuất 100/150 đơn']);
      expect(files).toHaveLength(0);
      expect(await t.reply(pageOf(many(50, 101), 150))).toEqual({ ...asked, page: '1' });
      expect(files.map(([name]) => name)).toEqual(['Đơn hàng Mây Xanh Quận 1 2026-12-11.csv']);
      const lines = (await files[0][1]).trim().split('\r\n');
      expect([lines.length, lines[1].split(',')[0], lines.at(-1)!.split(',')[0]]).toEqual([151, 'MX7K3Q01', 'MX7K3Q150']);
      expect([exporting(t).disabled, text(exporting(t)), t.toasts()]).toEqual([false, 'Xuất CSV', ['Đã xuất 150 đơn']]);
      // nút vừa bị khóa nên mất focus
      expect(document.activeElement).toBe(exporting(t));
    });

    it('đổi bộ lọc lúc đang xuất: file vẫn theo bộ lọc lúc bấm, danh sách theo bộ lọc mới', async () => {
      const t = await setup();
      const files = downloads();
      await t.boot('/don-hang?kenh=online');
      await t.press('Xuất CSV');
      const [first] = t.ctrl.match((r) => r.url === ORDERS_URL);
      await t.pick('Kênh', 'Tại quầy');
      await t.reply(pageOf([COUNTER]));
      first.flush(pageOf(many(100), 101));
      await t.settle();
      expect(await t.reply(pageOf(many(1, 101), 101))).toMatchObject({ channel: 'ONLINE', page: '1', size: '100' });
      expect([files.length, t.codes()]).toEqual([1, ['MX7K3Q02']]);
    });

    it('hơn 5.000 đơn: không tải, nói rõ', async () => {
      const t = await setup();
      const files = downloads();
      await t.boot(undefined, pageOf(LIST, 5_001));
      await t.press('Xuất CSV');
      await t.reply(pageOf(many(100), 5_001));
      expect([files.length, t.toasts(), t.calls().length, exporting(t).disabled]).toEqual([0, ['Có 5.001 đơn, nhiều hơn 5.000. Bạn chọn khoảng ngày ngắn hơn nhé.'], 0, false]);
    });

    it.each<[string, (r: TestRequest) => void, string]>([
      ['mất mạng', lose, 'Mất kết nối mạng nên chưa xuất được. Bạn thử lại nhé.'],
      ['máy chủ lỗi', refuse(503), 'Máy chủ đang lỗi nên chưa xuất được. Bạn thử lại nhé.'],
      ['hết quyền', refuse(403), 'Chưa xuất được: x'],
    ])('%s giữa chừng: báo, không cho ra file thiếu, xuất lại được', async (_, act, message) => {
      const t = await setup();
      const files = downloads();
      await t.boot(undefined, pageOf(LIST, 150));
      await t.press('Xuất CSV');
      await t.reply(pageOf(many(100), 150));
      await t.fails(act);
      expect([files.length, t.toasts(), exporting(t).disabled, text(exporting(t))]).toEqual([0, [message], false, 'Xuất CSV']);
    });

    it('rời trang thì dừng: hủy lời gọi, không hỏi tiếp, không tải file, không báo gì', async () => {
      const t = await setup();
      const files = downloads();
      await t.boot(undefined, pageOf(LIST, 250));
      await t.press('Xuất CSV');
      await t.reply(pageOf(many(100), 250));
      const [waiting] = t.ctrl.match((r) => r.url === ORDERS_URL);
      expect(paramsOf(waiting)['page']).toBe('1');
      await t.goto('/khac');
      expect(waiting.cancelled).toBe(true);
      await t.settle();
      expect([t.ctrl.match(() => true).length, files.length, t.toasts()]).toEqual([0, 0, []]);
    });
  });
});

describe('quyền vào /don-hang', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => document.documentElement.removeAttribute('style'));

  async function open(roles: StaffRole[], allowed: boolean, url = '/don-hang') {
    localStorage.setItem(KEY, 'R1');
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([staffAuthInterceptor])),
        provideHttpClientTesting(),
        { provide: AUTH_SESSION, useExisting: SessionStore },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const ctrl = TestBed.inject(HttpTestingController);
    const nav = harness.navigateByUrl(url);
    await flushStart(ctrl, roles);
    if (allowed) await flushRap(ctrl);
    await nav;
    const settle = async () => {
      for (let i = 0; i < 3; i++) {
        await new Promise((r) => setTimeout(r));
        await harness.fixture.whenStable();
      }
    };
    await settle();
    return { ctrl, settle, root: harness.fixture.nativeElement as HTMLElement };
  }

  it('soát vé: không có quyền, không hỏi đơn', async () => {
    const { ctrl, root } = await open(['TICKET_CHECKER'], false);
    expect(text(root)).toContain('Bạn không có quyền xem trang này');
    expect(ctrl.match((r) => r.url === ORDERS_URL)).toEqual([]);
  });

  it('khung thật: hủy đơn xong thì số ở menu hỏi lại ngay, không chờ nhịp', async () => {
    const { ctrl, root, settle } = await open(['TENANT_OWNER'], true, `/don-hang?don=${uid(1)}`);
    const count = () => ctrl.match((r) => r.url === ORDERS_URL && r.params.get('size') === '1').filter((r) => !r.cancelled);
    count()[0].flush(pageOf([], 0, 0));
    ctrl.expectOne(`${ORDERS_URL}/${uid(1)}`).flush(detail(PAID));
    await settle();
    expect(root.querySelector('.ad-count')).toBeNull();
    [...root.querySelectorAll<HTMLButtonElement>('.cb-drawer__foot button')].find((b) => text(b) === 'Hủy và hoàn tiền')!.click();
    await settle();
    const why = root.querySelector<HTMLTextAreaElement>('.cb-dialog textarea')!;
    why.value = 'Khách đổi suất';
    why.dispatchEvent(new Event('input', { bubbles: true }));
    why.form!.requestSubmit();
    await settle();
    ctrl.expectOne(`${ORDERS_URL}/${uid(1)}/refund`).flush(refunded(detail(PAID), 'Thu ngân · Khách đổi suất', { pending: true }));
    await settle();
    count()[0].flush(pageOf([], 1, 2));
    await settle();
    expect(text(root.querySelector('.ad-count'))).toBe('1');
    expect(text(root.querySelector('.dh-refunds'))).toBe('1 đơn đang chờ hoàn tiền · Xem');
  });

  it.each<StaffRole>(['CASHIER', 'CINEMA_MANAGER', 'TENANT_OWNER'])('%s vào được', async (role) => {
    const { ctrl, root } = await open([role], true);
    expect(text(root.querySelector('h1'))).toBe('Đơn hàng');
    expect(ctrl.match((r) => r.url === ORDERS_URL && r.params.get('size') === '20')).toHaveLength(1);
  });
});

