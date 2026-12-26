import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, PlatformOverview, staffAuthInterceptor } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, settle, tokens } from '@cinema/staff/testing';
import { routes } from '../../app.routes';
import { GRAFANA_URL } from '../../core/platform-app';
import { overview, OVERVIEW_URL, PLATFORM_USER, tenant } from '../../core/platform.fixture';

const TWO = [
  tenant(),
  tenant({ id: 't2', name: 'Rạp Hải Đăng', slug: 'hai-dang', status: 'LOCKED', brandColor: '#f2542d', cinemaCount: 1, ticketsThisMonth: 0, createdAt: '2026-11-18T03:00:00Z' }),
];
const two = (over: Partial<PlatformOverview> = {}) => overview({ tenants: TWO, ...over });

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const offline = (r: TestRequest) => r.error(new ProgressEvent('error'));
const down = (r: TestRequest, status = 500) => r.flush({ code: `HTTP_${status}`, message: 'x', details: {} }, { status, statusText: 'x' });
const setOnLine = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });

interface Options {
  url?: string;
  /** null: chưa trả lời. */
  data?: PlatformOverview | null;
  grafana?: string;
}

async function setup({ url = '/rap', data = two(), grafana }: Options = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes, withComponentInputBinding()),
      provideLocationMocks(),
      provideHttpClient(withInterceptors([staffAuthInterceptor])),
      provideHttpClientTesting(),
      { provide: AUTH_SESSION, useExisting: SessionStore },
      ...(grafana ? [{ provide: GRAFANA_URL, useValue: grafana }] : []),
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  // để nút Back của trình duyệt có tác dụng
  router.setUpLocationChangeListener();
  const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, PLATFORM_USER));
  await login;
  await harness.navigateByUrl(url);

  const page = () => (harness.fixture.nativeElement as HTMLElement).querySelector('main')!;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => page().querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...page().querySelectorAll<T>(sel)];
  const draw = async () => {
    await settle();
    await harness.fixture.whenStable();
  };
  /** Trả lời lượt hỏi đang chờ. */
  const answer = async (fn: (r: TestRequest) => void) => {
    fn(ctrl.expectOne(OVERVIEW_URL));
    await draw();
  };
  const reply = (o: PlatformOverview) => answer((r) => r.flush(o));
  /** Hỏi lại ngay, như lúc có mạng trở lại. */
  const again = async (fn: (r: TestRequest) => void) => {
    window.dispatchEvent(new Event('online'));
    await settle();
    await answer(fn);
  };
  await draw();
  if (data) await reply(data);
  const cards = () => $$('.cb-stat').map((c) => ['label', 'value', 'row'].map((k) => text(c.querySelector(`.cb-stat__${k}`))));
  const rows = () => $$('tbody tr').map((tr) => [...tr.querySelectorAll('td')].map(text));
  const names = () => $$('tbody tr b').map(text);
  const type = async (value: string) => {
    const box = (harness.fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[aria-label="Tìm rạp"]')!;
    box.value = value;
    box.dispatchEvent(new Event('input'));
    await draw();
  };
  const button = (label: string) => $$<HTMLButtonElement>('button').find((b) => text(b) === label);
  return { harness, ctrl, router, location: TestBed.inject(Location), page, $, $$, draw, answer, reply, again, cards, rows, names, type, button };
}

describe('TenantsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    setOnLine(true);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, 'onLine');
  });

  it('tiêu đề, ba thẻ số, bảng đủ cột đúng thứ tự', async () => {
    const { $, $$, cards, rows, ctrl } = await setup();
    expect([text($('h1')), text($('.ad-sub'))]).toEqual(['Rạp', 'Mỗi rạp là một tenant: trang bán vé riêng ở tên miền con, dữ liệu tách biệt.']);
    const create = $$<HTMLAnchorElement>('.ad-head a').at(-1);
    expect([text(create), create!.getAttribute('href')]).toEqual(['Tạo rạp mới', '/rap/moi']);
    expect(cards()).toEqual([
      ['Rạp đang hoạt động', '1 / 2', '1 rạp đang khóa'],
      ['Vé tháng 12', '12.480', '28%so với cùng kỳ tháng 11'],
      ['Thanh toán lỗi 24 giờ', '0,8%', '27 / 3.412 giao dịch'],
    ]);
    expect($('.cb-stat__delta--down')).not.toBeNull();
    expect($$('th').map(text)).toEqual(['Rạp', 'Tên miền con', 'Trạng thái', 'Số cụm', 'Vé tháng này', 'Tạo ngày', 'Thao tác']);
    // jsdom chạy ở localhost:3000 nên không suy được tên miền
    expect(rows()).toEqual([
      ['MXRạp Mây Xanh', 'may-xanh', 'Đang hoạt động', '2', '12.480', '02/11/2026', 'Xem'],
      ['HĐRạp Hải Đăng', 'hai-dang', 'Đã khóa', '1', '0', '18/11/2026', 'Xem'],
    ]);
    expect(text($('table caption'))).toBe('Danh sách rạp');
    expect($$('app-tenant-mark').map((m) => m.style.background)).toEqual(['rgb(47, 128, 237)', 'rgb(242, 84, 45)']);
    expect($('.ad-mono')).not.toBeNull();
    expect($('.cb-skel, [aria-busy="true"], app-stale-banner, .cb-live')).toBeNull();
    // khung đã hỏi rồi, trang không hỏi lần hai
    ctrl.verify();
  });

  it('Xem mở trang của rạp đó, trình đọc màn hình biết là rạp nào', async () => {
    const { $$, router, draw } = await setup();
    const links = $$<HTMLAnchorElement>('tbody a');
    expect(links.map((a) => [a.getAttribute('href'), a.getAttribute('aria-label')])).toEqual([
      ['/rap/t1', 'Xem Rạp Mây Xanh'],
      ['/rap/t2', 'Xem Rạp Hải Đăng'],
    ]);
    links[1].click();
    await draw();
    expect(router.url).toBe('/rap/t2');
  });

  it('đặt vé không trả lời: số vé là gạch, danh sách vẫn có', async () => {
    const { cards, rows, $ } = await setup({
      data: two({ tenants: TWO.map((t) => ({ ...t, ticketsThisMonth: null })), previousTickets: null, payments: null, stuck: null, services: { booking: false, payments: true } }),
    });
    expect(cards()).toEqual([
      ['Rạp đang hoạt động', '1 / 2', '1 rạp đang khóa'],
      ['Vé tháng 12', '—', 'Dịch vụ đặt vé chưa trả lời'],
      ['Thanh toán lỗi 24 giờ', '—', 'Dịch vụ đặt vé chưa trả lời'],
    ]);
    expect(rows().map((r) => [r[0], r[4]])).toEqual([['MXRạp Mây Xanh', '—'], ['HĐRạp Hải Đăng', '—']]);
    expect($('.cb-state')).toBeNull();
  });

  it('số mới về thì đổi tại chỗ, không dựng lại dòng', async () => {
    const { $$, rows, again } = await setup();
    const row = $$('tbody tr')[0];
    await again((r) => r.flush(two({ tenants: [tenant({ ticketsThisMonth: 12_481 }), TWO[1]] })));
    expect([rows()[0][4], $$('tbody tr')[0] === row]).toEqual(['12.481', true]);
  });

  it('màu và tên lạ do rạp đặt không làm vỡ trang', async () => {
    const { rows, $$ } = await setup({
      data: overview({ tenants: [tenant({ brandColor: '#zzz' }), tenant({ id: 't2', name: '🎬', brandColor: null }), tenant({ id: 't3', name: 'R'.repeat(80), createdAt: '' })] }),
    });
    expect([rows().length, $$('app-tenant-mark.is-plain').length, rows()[2][5]]).toEqual([3, 2, '—']);
  });

  describe('thẻ Grafana', () => {
    const lines = (e: Element) => [...e.children].map(text);

    it('ở máy mình không phải link', async () => {
      const { $ } = await setup();
      expect(lines($('.rp-grafana')!)).toEqual(['Tình trạng hệ thống', 'Grafana chỉ có trên cụm', 'Độ trễ, lỗi, WebSocket đang mở, tải từng service']);
      expect([$('.rp-grafana')!.tagName, $('.rp-grafana a')]).toEqual(['DIV', null]);
    });

    it('trên cụm mở Grafana ở thẻ mới', async () => {
      const { $ } = await setup({ grafana: 'https://grafana.x.vn' });
      const a = $<HTMLAnchorElement>('.rp-grafana')!;
      expect([a.tagName, a.getAttribute('href'), a.target, a.rel]).toEqual(['A', 'https://grafana.x.vn', '_blank', 'noopener']);
      expect(lines(a)).toEqual(['Tình trạng hệ thống', 'Mở Grafana, mở ở thẻ mới', 'Độ trễ, lỗi, WebSocket đang mở, tải từng service']);
    });
  });

  describe('tìm', () => {
    it('gõ tìm thì địa chỉ đổi, bảng lọc ngay, thẻ số giữ nguyên; Back trả lại', async () => {
      const { router, location, names, type, cards, draw } = await setup();
      const all = cards();
      await type('hai d');
      expect([router.url, names()]).toEqual(['/rap?tim=hai%20d', ['Rạp Hải Đăng']]);
      expect(cards()).toEqual(all);
      location.back();
      await draw();
      expect([router.url, names()]).toEqual(['/rap', ['Rạp Mây Xanh', 'Rạp Hải Đăng']]);
      await type('may-x');
      expect(names()).toEqual(['Rạp Mây Xanh']);
    });

    it('mở thẳng địa chỉ có chữ tìm', async () => {
      const { names } = await setup({ url: '/rap?tim=%20M%C3%A2y%20' });
      expect(names()).toEqual(['Rạp Mây Xanh']);
    });

    it('không khớp rạp nào: nói đúng chữ đang tìm, không mời tạo rạp', async () => {
      const { $, rows, type } = await setup();
      await type(' <b>Sao</b> ');
      expect([rows(), text($('.cb-state__title')), $('.cb-state a')]).toEqual([[], 'Không có rạp nào khớp “<b>Sao</b>”', null]);
      await type('');
      expect([rows().length, $('.cb-state')]).toEqual([2, null]);
    });

    it('địa chỉ có hai chữ tìm thì hiện đủ, như ô tìm đang trống', async () => {
      const { names } = await setup({ url: '/rap?tim=may&tim=hai' });
      expect(names()).toHaveLength(2);
    });
  });

  it('chưa có rạp nào: mời tạo rạp, kể cả khi địa chỉ còn chữ tìm', async () => {
    const { $, $$, cards } = await setup({ url: '/rap?tim=may', data: overview({ tenants: [], previousTickets: 0, payments: { failed: 0, total: 0 } }) });
    expect(text($('.cb-state__title'))).toBe('Chưa có rạp nào');
    expect([text($('.cb-state a')), $('.cb-state a')!.getAttribute('href')]).toEqual(['Tạo rạp mới', '/rap/moi']);
    expect($$('table')).toEqual([]);
    expect(cards()[2]).toEqual(['Thanh toán lỗi 24 giờ', '—', 'Chưa có giao dịch nào']);
  });

  it('đang tải là khung xương', async () => {
    const { $, $$, reply, rows } = await setup({ data: null });
    expect(text($('h1'))).toBe('Rạp');
    expect($('[aria-busy="true"]')).not.toBeNull();
    expect($$('.cb-skel').length).toBeGreaterThan(20);
    expect([$$('.cb-stat, .cb-state').length, $$('th').length]).toEqual([0, 7]);
    await reply(two());
    expect([$('.cb-skel, [aria-busy="true"]'), rows().length]).toEqual([null, 2]);
  });

  it('lỗi 500 lúc mở trang: nói rõ mã lỗi, Thử lại thì hỏi lại', async () => {
    const { $, answer, button, draw, reply, rows } = await setup({ data: null });
    await answer((r) => down(r));
    expect(text($('[role="alert"]'))).toContain('Máy chủ không phản hồi khi tải danh sách rạp (mã lỗi 500).');
    expect($('table')).toBeNull();
    button('Thử lại')!.click();
    await draw();
    expect($('[aria-busy="true"]')).not.toBeNull();
    await reply(two());
    expect([$('[role="alert"]'), rows().length]).toEqual([null, 2]);
  });

  it('403: câu dành cho chủ nền tảng', async () => {
    const { $, answer } = await setup({ data: null });
    await answer((r) => down(r, 403));
    expect(text($('[role="alert"]'))).toContain('Tài khoản này không xem được danh sách rạp. Bạn đăng nhập bằng tài khoản chủ nền tảng nhé.');
  });

  it('lỡ một nhịp hỏi thì báo đang kết nối lại, số cũ còn', async () => {
    const { $, rows, again } = await setup();
    await again((r) => down(r, 503));
    expect([text($('.ad-head .cb-live')), rows().length, $('.is-old')]).toEqual(['Đang kết nối lại…', 2, null]);
    await again((r) => r.flush(two()));
    expect($('.cb-live')).toBeNull();
  });

  it('mất mạng: giữ số cũ, làm mờ, dải báo ở đầu trang; vẫn tìm được; Thử lại hỏi ngay', async () => {
    const { $, page, cards, names, again, type, button, draw, answer } = await setup();
    const before = cards();
    setOnLine(false);
    await again(offline);
    expect(text($('app-stale-banner'))).toMatch(/^Mất kết nối mạng\. Số liệu bên dưới là bản lúc \d\d:\d\d và chưa tự cập nhật\./);
    expect(page().querySelector('app-tenants-page')!.firstElementChild).toBe($('app-stale-banner'));
    expect([cards(), names().length, $('.is-old table') !== null]).toEqual([before, 2, true]);
    await type('may');
    expect(names()).toEqual(['Rạp Mây Xanh']);
    setOnLine(true);
    button('Thử lại')!.click();
    await draw();
    await answer((r) => r.flush(two()));
    expect($('app-stale-banner, .is-old')).toBeNull();
  });

  it('mất mạng qua đêm cuối tháng: số cũ vẫn mang tên tháng của nó', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    // 23:55 ngày 31/12 giờ Việt Nam, rồi 00:01 ngày 1/1
    vi.setSystemTime(new Date('2026-12-31T16:55:00Z'));
    const { cards, again } = await setup({ data: two({ asOf: '2026-12-31T16:55:00Z' }) });
    vi.setSystemTime(new Date('2026-12-31T17:01:00Z'));
    setOnLine(false);
    await again(offline);
    expect(cards()[1].filter((_, i) => i !== 1)).toEqual(['Vé tháng 12', '28%so với cùng kỳ tháng 11']);
    setOnLine(true);
    await again((r) => r.flush(two({ asOf: '2026-12-31T17:01:00Z', previousTickets: 0 })));
    expect(cards()[1].filter((_, i) => i !== 1)).toEqual(['Vé tháng 1', 'Cùng kỳ tháng 12 chưa có vé']);
  });
});
