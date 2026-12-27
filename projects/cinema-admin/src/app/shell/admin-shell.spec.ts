import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, Routes, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, ServerClock, StaffApi, staffAuthInterceptor, StaffUser, TenantInfo } from '@cinema/api-client';
import { SessionStore, UnsavedChanges } from '@cinema/staff';
import { AUTH, settle, tokens } from '@cinema/staff/testing';
import { routes } from '../app.routes';
import { lockedInterceptor } from '../core/locked.interceptor';
import { CINEMAS, CINEMAS_URL, TENANT, TENANT_URL } from '../core/rap.fixture';
import { RapStore } from '../core/rap.store';
import { ORDERS_URL } from '../pages/orders/orders.fixture';
import { NAV, navFor } from './nav';

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const paths = (list: Routes): string[] => list.flatMap((r) => [...(r.path ? [`/${r.path}`] : []), ...paths(r.children ?? [])]);

@Component({ template: '' })
class Blank {}

/** Route thật, riêng trang trong khung để trống: mỗi trang có spec riêng. Thêm một trang con để kiểm menu. */
const shellOnly = routes.map((r) => ({
  ...r,
  children: r.children && [...r.children.map((c) => ({ ...c, loadComponent: undefined, component: Blank })), { path: 'cum-rap/phong/r1', component: Blank }],
}));

interface Options {
  user?: Partial<StaffUser>;
  cinemas?: typeof CINEMAS;
  tenant?: TenantInfo;
  url?: string;
  /** Header Date của server. */
  date?: string;
}

async function setup({ user = {}, cinemas = CINEMAS, tenant = TENANT, url = '/tong-quan', date }: Options = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(shellOnly, withComponentInputBinding()),
      provideHttpClient(withInterceptors([lockedInterceptor, staffAuthInterceptor])),
      provideHttpClientTesting(),
      { provide: AUTH_SESSION, useExisting: SessionStore },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const session = TestBed.inject(SessionStore);
  const rap = TestBed.inject(RapStore);
  const login = session.login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { name: 'Lâm Hà', roles: ['TENANT_OWNER'], ...user }));
  await login;
  if (date) TestBed.inject(ServerClock).observe(date);
  const nav = harness.navigateByUrl(url);
  await settle();
  ctrl.expectOne(TENANT_URL).flush(tenant);
  ctrl.expectOne(CINEMAS_URL).flush(cinemas);
  await nav;

  const root = harness.fixture.nativeElement as HTMLElement;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const draw = async () => {
    await settle();
    await harness.fixture.whenStable();
  };
  await draw();
  const links = () => $$<HTMLAnchorElement>('nav a');
  const current = () => links().filter((a) => a.getAttribute('aria-current') === 'page').map(text);
  const account = () => $<HTMLButtonElement>('.ad-top button[aria-expanded]')!;
  const logout = () => $$<HTMLButtonElement>('.ad-top button').find((b) => text(b) === 'Đăng xuất');
  const openMenu = async () => {
    account().focus();
    account().click();
    await draw();
    expect(logout()).toBeDefined();
  };
  return { harness, ctrl, router, session, rap, $, $$, draw, links, current, account, logout, openMenu };
}

describe('AdminShell', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.documentElement.removeAttribute('style');
  });

  it('menu: 10 mục đúng thứ tự', async () => {
    const { $, $$, links } = await setup();
    expect($('nav')!.getAttribute('aria-label')).toBe('Quản trị rạp');
    expect(links().map((a) => [text(a), a.getAttribute('href')])).toEqual([
      ['Tổng quan', '/tong-quan'],
      ['Lịch chiếu', '/lich-chieu'],
      ['Phim', '/phim'],
      ['Cụm rạp & Phòng chiếu', '/cum-rap'],
      ['Bảng giá', '/bang-gia'],
      ['Đơn hàng', '/don-hang'],
      ['Bán tại quầy', '/quay'],
      ['Soát vé', '/soat-ve'],
      ['Nhân viên', '/nhan-vien'],
      ['Cài đặt rạp', '/cai-dat'],
    ]);
    expect($$('.ad-navlabel').map(text)).toEqual(['Tại rạp', 'Quản lý']);
    expect($$('ul.ad-nav').map((ul) => ul.querySelectorAll('li > a').length)).toEqual([6, 2, 2]);
    expect(links().every((a) => a.querySelector('svg.cb-icon'))).toBe(true);
  });

  it('mọi mục menu đều có route', () => {
    expect(NAV).toHaveLength(10);
    for (const it of NAV) expect(paths(routes)).toContain(it.path);
  });

  it('menu theo vai trò', () => {
    const labels = (...roles: StaffUser['roles']) => navFor(roles).map((it) => it.label);
    expect(labels('TENANT_OWNER').slice(-2)).toEqual(['Nhân viên', 'Cài đặt rạp']);
    expect(labels('CINEMA_MANAGER')).toEqual(['Tổng quan', 'Lịch chiếu', 'Phim', 'Cụm rạp & Phòng chiếu', 'Bảng giá', 'Đơn hàng', 'Bán tại quầy', 'Soát vé']);
    expect(labels('CASHIER')).toEqual(['Đơn hàng', 'Bán tại quầy']);
    expect(labels('TICKET_CHECKER')).toEqual(['Soát vé']);
    expect(labels('CASHIER', 'TICKET_CHECKER')).toEqual(['Đơn hàng', 'Bán tại quầy', 'Soát vé']);
  });

  it('đánh dấu mục đang mở, kể cả khi địa chỉ có ngày hoặc ở trang con', async () => {
    const { $, current, router, draw, links } = await setup();
    const shell = $('app-admin-shell');
    expect(current()).toEqual(['Tổng quan']);
    links()[1].click();
    await draw();
    expect([router.url, current()]).toEqual(['/lich-chieu', ['Lịch chiếu']]);
    await router.navigateByUrl('/lich-chieu?ngay=2026-12-25');
    await draw();
    expect(current()).toEqual(['Lịch chiếu']);
    for (const url of ['/phim', '/phim/moi']) {
      await router.navigateByUrl(url);
      await draw();
      expect([router.url, current()]).toEqual([url, ['Phim']]);
    }
    for (const url of ['/cum-rap', '/cum-rap/phong/r1']) {
      await router.navigateByUrl(url);
      await draw();
      expect([router.url, current()]).toEqual([url, ['Cụm rạp & Phòng chiếu']]);
    }
    // khung giữ nguyên khi đổi trang
    expect($('app-admin-shell')).toBe(shell);
  });

  it('logo, vai trò, tài khoản; không đặt data-theme', async () => {
    const { $, account } = await setup();
    expect(text($('.ad-logo .cb-logo__name'))).toBe('Rạp Mây XanhQuản trị rạp');
    expect(text($('.ad-sidefoot'))).toBe('Bạn đang dùng vai trò Chủ rạp. Thu ngân và soát vé chỉ thấy phần của mình.');
    expect(text($('.ad-sidefoot b'))).toBe('Chủ rạp');
    expect(text(account())).toBe('LHLâm HàChủ rạp');
    // data-theme khai lại --brand, che màu rạp đặt ở <html>
    expect($('[data-theme]')).toBeNull();
    expect(document.documentElement.style.getPropertyValue('--brand-soft')).toMatch(/^#/);
  });

  it('quản lý cụm kiêm thu ngân hiện vai trò Quản lý cụm', async () => {
    const { $, account } = await setup({ user: { roles: ['CASHIER', 'CINEMA_MANAGER'] } });
    expect(text($('.ad-sidefoot b'))).toBe('Quản lý cụm');
    expect(text(account())).toContain('Quản lý cụm');
  });

  it('quản lý chỉ được một cụm, hoặc rạp chưa có cụm nào: không có ô chọn cụm', async () => {
    for (const cinemas of [CINEMAS.slice(0, 1), []]) {
      const { $, links } = await setup({ user: { roles: ['CINEMA_MANAGER'] }, cinemas });
      expect($('select')).toBeNull();
      expect(links()).toHaveLength(8);
      TestBed.resetTestingModule();
    }
  });

  it('đổi cụm', async () => {
    const { $, $$, rap, draw } = await setup();
    const sel = $<HTMLSelectElement>('.ad-top select[aria-label="Cụm rạp"]')!;
    const options = () => $$<HTMLOptionElement>('option').map((o) => [text(o), o.selected]);
    expect(options()).toEqual([['Mây Xanh Quận 1', true], ['Mây Xanh Thủ Đức', false]]);
    sel.value = 'c2';
    sel.dispatchEvent(new Event('change'));
    await draw();
    expect(rap.cinema()?.id).toBe('c2');
    expect(options()).toEqual([['Mây Xanh Quận 1', false], ['Mây Xanh Thủ Đức', true]]);
  });

  it('ngày theo giờ server ở Việt Nam, tự đổi khi qua 0 giờ', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    // 23:58 T7 12/12 giờ VN; máy chạy chậm một ngày
    vi.setSystemTime(new Date('2026-12-11T16:58:00Z'));
    const { $, draw } = await setup({ date: 'Sat, 12 Dec 2026 16:58:00 GMT' });
    expect(text($('.ad-top .ad-num'))).toBe('T7 · 12/12/2026');
    vi.advanceTimersByTime(3 * 60_000);
    await draw();
    expect(text($('.ad-top .ad-num'))).toBe('CN · 13/12/2026');
  });

  it('rời khung thì hết nhịp đồng hồ và nhịp hỏi số đơn chờ hoàn tiền', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { harness, ctrl, draw } = await setup();
    // lời gọi còn chờ thì có thêm đồng hồ quá giờ của nó
    ctrl.expectOne((r) => r.url === ORDERS_URL).flush({ items: [], total: 0, tickets: 0 });
    await draw();
    expect(vi.getTimerCount()).toBe(2);
    await harness.navigateByUrl('/khong-co-quyen');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('menu tài khoản: mở, đóng bằng chính nút đó, Esc đóng và trả focus', async () => {
    const { $, account, logout, openMenu, draw } = await setup();
    expect([account().getAttribute('aria-expanded'), logout()]).toEqual(['false', undefined]);
    await openMenu();
    expect(account().getAttribute('aria-expanded')).toBe('true');
    expect($(`#${account().getAttribute('aria-controls')}`)!.contains(logout()!)).toBe(true);
    account().click();
    await draw();
    expect([account().getAttribute('aria-expanded'), logout()]).toEqual(['false', undefined]);
    await openMenu();
    logout()!.focus();
    logout()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await draw();
    expect(logout()).toBeUndefined();
    expect(document.activeElement).toBe(account());
  });

  it('bấm chỗ trống thì đóng và trả focus, bấm vào ô khác thì để focus ở ô đó', async () => {
    const { $, account, logout, openMenu, draw } = await setup();
    await openMenu();
    // trình duyệt bỏ focus trước khi phát click
    account().blur();
    $('main')!.click();
    await draw();
    expect(logout()).toBeUndefined();
    expect(document.activeElement).toBe(account());
    await openMenu();
    const sel = $<HTMLSelectElement>('select')!;
    sel.focus();
    sel.click();
    await draw();
    expect(logout()).toBeUndefined();
    expect(document.activeElement).toBe(sel);
  });

  it('Tab ra khỏi menu thì đóng', async () => {
    const { account, logout, openMenu, links, draw } = await setup();
    await openMenu();
    logout()!.focus();
    await draw();
    expect(logout()).toBeDefined();
    links()[0].focus();
    await draw();
    expect(logout()).toBeUndefined();
    expect(document.activeElement).toBe(links()[0]);
    expect(account().getAttribute('aria-expanded')).toBe('false');
  });

  it('chuyển trang (vd. nút Quay lại) thì menu đóng', async () => {
    const { router, account, logout, openMenu, draw } = await setup();
    await openMenu();
    await router.navigateByUrl('/lich-chieu');
    await draw();
    expect(logout()).toBeUndefined();
    expect(account().getAttribute('aria-expanded')).toBe('false');
  });

  it('Đổi mật khẩu nằm trên Đăng xuất, mở màn đổi mật khẩu và nhớ trang đang mở', async () => {
    const { $, $$, router, openMenu, draw } = await setup({ url: '/lich-chieu?ngay=2026-12-25' });
    await openMenu();
    expect($$('#tai-khoan a, #tai-khoan button').map(text)).toEqual(['Đổi mật khẩu', 'Đăng xuất']);
    expect($('#tai-khoan a svg.cb-icon')).not.toBeNull();
    $('#tai-khoan a')!.click();
    await draw();
    expect(router.url).toBe('/doi-mat-khau?tiep=%2Flich-chieu%3Fngay%3D2026-12-25');
    expect($('app-password-page')).not.toBeNull();
    expect($('app-admin-shell')).toBeNull();
  });

  it('đổi mật khẩu lúc có thay đổi chưa lưu cũng hỏi, Ở lại thì trả focus về nút tài khoản', async () => {
    const { harness, $, $$, router, account, openMenu, draw } = await setup({ url: '/phim/moi' });
    TestBed.inject(UnsavedChanges).track(signal(true), TestBed.inject(DestroyRef));
    await openMenu();
    $('#tai-khoan a')!.focus();
    $('#tai-khoan a')!.click();
    // đang hỏi thì lần chuyển trang còn treo, whenStable() không xong
    await settle();
    harness.detectChanges();
    expect(text($('.cb-dialog__title'))).toBe('Bạn có thay đổi chưa lưu');
    $$<HTMLButtonElement>('.cb-dialog__actions button').find((b) => text(b) === 'Ở lại')!.click();
    await draw();
    expect([$('.cb-dialog'), router.url]).toEqual([null, '/phim/moi']);
    expect(document.activeElement).toBe(account());
  });

  it('đăng xuất: bấm đúp chỉ gửi một lần, về Đăng nhập', async () => {
    const { ctrl, router, session, logout, openMenu, draw } = await setup();
    await openMenu();
    const button = logout()!;
    button.click();
    button.click();
    await draw();
    ctrl.expectOne(`${AUTH}/logout`);
    expect(session.state()).toBe('out');
    expect(router.url).toBe('/dang-nhap');
  });

  describe('đăng xuất khi quầy còn lượt giữ đã lưu', () => {
    const HOLD = '/api/v1/booking/holds/h1';
    const PLAIN = { showtimeId: 's1', holdId: 'h1' };
    const start = async (saved: object) => {
      const t = await setup({ url: '/don-hang' });
      sessionStorage.setItem('cb-pos-hold', JSON.stringify(saved));
      await t.openMenu();
      t.logout()!.click();
      await t.draw();
      return { ...t, kept: () => JSON.parse(sessionStorage.getItem('cb-pos-hold') ?? 'null') as unknown };
    };

    it.each<[string, (r: TestRequest) => void]>([
      ['nhả được', (r) => r.flush(null)],
      ['mất mạng', (r) => r.error(new ProgressEvent('error'))],
    ])('nhả ghế trước khi bỏ phiên (%s)', async (_name, reply) => {
      const { ctrl, session, router, draw, kept } = await start(PLAIN);
      expect(session.state()).toBe('in');
      reply(ctrl.expectOne((r) => r.method === 'DELETE' && r.url === HOLD));
      await draw();
      ctrl.expectOne(`${AUTH}/logout`);
      expect([session.state(), router.url, kept()]).toEqual(['out', '/dang-nhap', null]);
    });

    it('đang chưa rõ đã thu tiền: không nhả vì có thể đã thành đơn, giữ bản lưu cho người đó quay lại', async () => {
      const unsure = { ...PLAIN, unsure: { userId: 'u1', method: 'CASH', given: 200000, seats: ['g9'] } };
      const { ctrl, session, router, kept } = await start(unsure);
      ctrl.expectNone((r) => r.url === HOLD);
      ctrl.expectOne(`${AUTH}/logout`);
      expect([session.state(), router.url, kept()]).toEqual(['out', '/dang-nhap', unsure]);
    });
  });

  it('đăng xuất cũng hỏi', async () => {
    const { $, $$, ctrl, router, session, account, logout, openMenu, draw } = await setup();
    const dirty = signal(true);
    sessionStorage.setItem('cb-pos-hold', JSON.stringify({ showtimeId: 's1', holdId: 'h1' }));
    TestBed.inject(UnsavedChanges).track(dirty, TestBed.inject(DestroyRef));
    const press = async (label: string) => {
      $$<HTMLButtonElement>('.cb-dialog__actions button').find((b) => text(b) === label)!.click();
      await draw();
    };
    const askLogout = async () => {
      await openMenu();
      logout()!.focus();
      logout()!.click();
      logout()!.click();
      await draw();
    };
    await askLogout();
    expect([text($('.cb-dialog__title')), text($('.cb-dialog__desc'))]).toEqual(['Bạn có thay đổi chưa lưu', 'Rời trang này thì mất các thay đổi vừa làm.']);
    expect([$$('.cb-dialog').length, text(document.activeElement)]).toEqual([1, 'Ở lại']);
    await press('Ở lại');
    ctrl.expectNone(`${AUTH}/logout`);
    ctrl.expectNone((r) => r.method === 'DELETE');
    expect([$('.cb-dialog'), session.state(), router.url]).toEqual([null, 'in', '/tong-quan']);
    // nút Đăng xuất đã mất cùng menu
    expect(document.activeElement).toBe(account());
    await askLogout();
    await press('Rời trang');
    ctrl.expectOne((r) => r.method === 'DELETE').flush(null);
    await draw();
    ctrl.expectOne(`${AUTH}/logout`);
    expect([$('.cb-dialog'), session.state(), router.url]).toEqual([null, 'out', '/dang-nhap']);
  });

  describe('rạp bị khóa', () => {
    const LOCKED = { ...TENANT, onlineSalesEnabled: false, locked: true };
    const STRIP = 'Rạp đang bị khóa. Bạn vẫn xem được dữ liệu, soát vé và hoàn tiền cho khách; bán vé và sửa dữ liệu thì chưa được. Liên hệ chủ nền tảng để mở lại.';

    it('mở app lúc đã khóa: dải nằm trên nội dung ở mọi trang trong khung, menu vẫn đủ', async () => {
      const { $, $$, router, draw, links } = await setup({ tenant: LOCKED });
      const strip = $('.ad-banner--danger')!;
      expect([text(strip), $$('.ad-banner').length, links().length]).toEqual([STRIP, 1, 10]);
      // đứng ngoài .ad-page: dải mất mạng của trang tràn lề lên trên sẽ đè vào
      expect([strip.closest('main'), $('.ad-top')!.nextElementSibling!.contains(strip)]).toEqual([null, true]);
      await router.navigateByUrl('/don-hang');
      await draw();
      expect($('.ad-banner--danger')).toBe(strip);
    });

    it('không khóa thì không có dải; chủ rạp tự tắt bán online cũng không', async () => {
      for (const tenant of [TENANT, { ...TENANT, onlineSalesEnabled: false, locked: false }]) {
        const { $ } = await setup({ tenant });
        expect($('.ad-banner')).toBeNull();
        TestBed.resetTestingModule();
      }
    });

    it('bị khóa giữa chừng: lần lưu bị từ chối làm dải hiện, trang đang mở không tải lại', async () => {
      const { $, ctrl, draw, harness } = await setup();
      const page = $('router-outlet')!.nextElementSibling;
      TestBed.inject(StaffApi).savePrices('c1', { NORMAL: 1 }).subscribe({ error: () => undefined });
      ctrl.expectOne((r) => r.method === 'PUT').flush({ code: 'TENANT_LOCKED', message: 'x', details: {} }, { status: 409, statusText: 'x' });
      ctrl.expectOne(TENANT_URL).flush(LOCKED);
      await draw();
      harness.detectChanges();
      expect([text($('.ad-banner--danger')), $('router-outlet')!.nextElementSibling === page]).toEqual([STRIP, true]);
    });

    it('mở khóa thì dải tự mất trong 60 giây', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const { $, ctrl, draw } = await setup({ tenant: LOCKED });
      expect($('.ad-banner--danger')).not.toBeNull();
      vi.advanceTimersByTime(60_000);
      ctrl.expectOne(TENANT_URL).flush(TENANT);
      await draw();
      expect($('.ad-banner--danger')).toBeNull();
    });

    it('màn Soát vé không có dải: vẫn làm việc bình thường', async () => {
      const { $, router, draw } = await setup({ tenant: LOCKED });
      await router.navigateByUrl('/soat-ve');
      await draw();
      expect([!!$('app-gate-page'), $('app-locked-banner'), $('.ad-banner--danger')]).toEqual([true, null, null]);
    });
  });

  describe('số đơn chờ hoàn tiền ở menu Đơn hàng', () => {
    const calls = (ctrl: HttpTestingController) => ctrl.match((r) => r.url === ORDERS_URL).filter((r) => !r.cancelled);
    const orders = (links: () => HTMLAnchorElement[]) => links().find((a) => a.getAttribute('href') === '/don-hang')!;
    const page = (total: number) => ({ items: [], total, tickets: 0 });

    it.each<StaffUser['roles'][number]>(['TENANT_OWNER', 'CINEMA_MANAGER'])('%s: hiện số kèm nhãn đọc, hỏi lại mỗi phút, hết đơn thì ẩn', async (role) => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const { ctrl, links, draw } = await setup({ user: { roles: [role] } });
      expect(text(orders(links))).toBe('Đơn hàng');
      const [first, ...more] = calls(ctrl);
      expect([more.length, first.request.params.toString()]).toEqual([0, 'cinemaId=c1&status=PAID_NO_SEAT,REFUND_PENDING&page=0&size=1']);
      first.flush(page(3));
      await draw();
      const badge = orders(links).querySelector('.ad-count')!;
      expect([text(badge), badge.getAttribute('role'), badge.getAttribute('aria-label')]).toEqual(['3', 'img', '3 đơn đang chờ hoàn tiền']);
      vi.advanceTimersByTime(60_000);
      calls(ctrl)[0].flush(page(0));
      await draw();
      expect(orders(links).querySelector('.ad-count')).toBeNull();
    });

    it('hỏi lỗi thì ẩn số, lần sau hỏi được thì hiện lại', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const { ctrl, links, draw } = await setup();
      calls(ctrl)[0].flush(page(2));
      await draw();
      vi.advanceTimersByTime(60_000);
      calls(ctrl)[0].flush({ code: 'X', message: 'x', details: {} }, { status: 503, statusText: 'x' });
      await draw();
      expect(orders(links).querySelector('.ad-count')).toBeNull();
      vi.advanceTimersByTime(60_000);
      calls(ctrl)[0].flush(page(1));
      await draw();
      expect(text(orders(links).querySelector('.ad-count'))).toBe('1');
    });

    it('đổi cụm thì hỏi lại, không giữ số của cụm cũ', async () => {
      const { ctrl, links, rap, draw } = await setup();
      calls(ctrl)[0].flush(page(2));
      await draw();
      rap.selectCinema('c2');
      await draw();
      expect(orders(links).querySelector('.ad-count')).toBeNull();
      const [r] = calls(ctrl);
      expect(r.request.params.get('cinemaId')).toBe('c2');
      r.flush(page(5));
      await draw();
      expect(text(orders(links).querySelector('.ad-count'))).toBe('5');
    });

    it('thu ngân không hỏi, và chỉ thấy Đơn hàng với Bán tại quầy', async () => {
      const { ctrl, links } = await setup({ user: { roles: ['CASHIER'] }, url: '/don-hang' });
      expect(calls(ctrl)).toHaveLength(0);
      expect(links().map((a) => a.getAttribute('href'))).toEqual(['/don-hang', '/quay']);
    });
  });

  it('Bỏ qua menu: điểm dừng Tab đầu tiên, nhảy tới nội dung mà không đổi địa chỉ', async () => {
    const { $, $$, router, draw } = await setup({ url: '/lich-chieu?ngay=2026-12-25' });
    const skip = $$('a, button, select')[0];
    expect(text(skip)).toBe('Bỏ qua menu');
    skip.focus();
    skip.click();
    await draw();
    const main = $('main')!;
    expect(document.activeElement).toBe(main);
    expect([router.url, location.hash]).toEqual(['/lich-chieu?ngay=2026-12-25', '']);
    // rời đi rồi thì bấm vào nội dung không làm cả khối nhận focus
    main.blur();
    expect(main.hasAttribute('tabindex')).toBe(false);
  });
});
