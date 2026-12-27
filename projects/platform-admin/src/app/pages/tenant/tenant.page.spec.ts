import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, PlatformTenantDetail, staffAuthInterceptor } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, settle as tick, tokens } from '@cinema/staff/testing';
import { ToastService } from '@cinema/ui';
import { routes } from '../../app.routes';
import { overview, OVERVIEW_URL, owner, PLATFORM_USER, tenant, tenantDetail } from '../../core/platform.fixture';

const SECRET = 'kH3_vQ9-zTq7LmXw2RbYc8NfJ5sGdP1uE6aKo0tViZr';
const url = (id = 't1') => `/api/v1/core/platform/tenants/${id}`;
const HAI_DANG = tenantDetail({
  tenant: tenant({ id: 't2', name: 'Rạp Hải Đăng', slug: 'hai-dang', brandColor: '#f2542d', ticketsThisMonth: 3215, createdAt: '2026-11-17T17:30:00Z' }),
  owners: [owner({ id: 'o2', name: 'Hồ Bảo Trân', email: 'tran.ho@example.com', mustChangePassword: false, lastSeenAt: '2026-12-20T03:00:00Z' })],
  cinemas: ['Hải Đăng Nha Trang'], rooms: 4, seats: 486, accounts: 9, revenueThisMonth: 289_350_000, merchantCode: 'HD-TEST-0192', webhooks: { sent: 996, total: 1000 },
});

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = `HTTP_${status}`) => (r: TestRequest) => r.flush({ code, message: 'x', details: {} }, { status, statusText: 'x' });
const setOnLine = (v: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });

/** Trang nằm trong khung thật; `data` null thì chưa trả lời. */
async function setup({ at = '/rap/t1', data = tenantDetail() as PlatformTenantDetail | null } = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes, withComponentInputBinding()),
      provideLocationMocks(),
      provideHttpClient(withInterceptors([staffAuthInterceptor])),
      provideHttpClientTesting(),
      { provide: AUTH_SESSION, useExisting: SessionStore },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const session = TestBed.inject(SessionStore);
  const toasts = TestBed.inject(ToastService);
  const login = session.login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, PLATFORM_USER));
  await login;
  await harness.navigateByUrl(at);
  const root = harness.fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await tick();
      harness.detectChanges();
    }
  };
  const one = (method: string, path: string) => {
    const all = ctrl.match((r) => r.method === method && r.url === path);
    expect(all.map((r) => `${r.request.method} ${r.request.url}`)).toEqual([`${method} ${path}`]);
    return all[0];
  };
  const answer = async (method: string, path: string, act: (r: TestRequest) => void) => {
    act(one(method, path));
    await settle();
  };
  const reply = (d: PlatformTenantDetail) => answer('GET', url(d.tenant.id), (r) => r.flush(d));
  /** Nhịp hỏi lại: cùng đường với lúc có mạng trở lại. */
  const again = async (act: (r: TestRequest) => void, id = 't1') => {
    window.dispatchEvent(new Event('online'));
    await settle();
    ctrl.match(OVERVIEW_URL).forEach((r) => r.flush(overview()));
    await answer('GET', url(id), act);
  };
  await settle();
  ctrl.match(OVERVIEW_URL).forEach((r) => r.flush(overview()));
  await settle();
  if (data) await reply(data);

  /** Cứ 15 phút phiên đổi token một lần: user là object mới, vẫn là người đó. */
  const renewSession = async () => {
    const renewed = session.refresh();
    await settle();
    one('POST', `${AUTH}/refresh`).flush(tokens(6, { ...PLATFORM_USER }));
    await renewed;
    await settle();
  };
  /** Tab khác đăng nhập người khác: tab này đổi theo ngay tại trang đang mở. */
  const switchUser = async () => {
    const login = session.login('b@b.c', 'mat-khau', true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(5, { ...PLATFORM_USER, id: 'p2' }));
    await login;
    await settle();
  };
  const button = (label: string) => [...($('.cb-dialog') ?? root).querySelectorAll('button')].find((b) => text(b) === label || b.getAttribute('aria-label') === label);
  const press = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled]).toEqual([label, false]);
    b!.focus();
    b!.click();
    await settle();
  };
  const go = async (to: string) => {
    void router.navigateByUrl(to);
    await settle();
  };
  const lines = () => Object.fromEntries($$('main dt').map((dt) => [text(dt), text(dt.nextElementSibling)]));
  const key = () => text($('[data-key]'));
  const dialog = () => text($('.cb-dialog__title'));
  const leaked = () => [document.documentElement.outerHTML, router.url, JSON.stringify([history.state, { ...localStorage }, { ...sessionStorage }, toasts.toasts()])].some((s) => s.includes(SECRET));
  /** Tạo lại khóa, chờ trả lời. */
  const regenerate = async () => {
    await press('Tạo lại khóa');
    await press('Tạo lại khóa');
    return one('PUT', `${url()}/merchant`);
  };
  const newKey = async () => {
    (await regenerate()).flush({ merchantCode: 'MSENHONG1', secret: SECRET });
    await settle();
    await reply(tenantDetail());
    expect(key()).toBe(SECRET);
  };
  return { harness, root, ctrl, router, session, toasts, $, $$, settle, one, answer, reply, again, switchUser, renewSession, button, press, go, lines, key, dialog, leaked, regenerate, newKey };
}

describe('TenantPage', () => {
  // Nạp sẵn mã của trang kia, để chuyển sang đó không phải chờ tải.
  beforeAll(() => import('../tenant-new/tenant-new.page'));
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    Reflect.deleteProperty(navigator, 'onLine');
  });

  it('đầu trang, thẻ Thông tin, thẻ Merchant đủ chữ', async () => {
    const { $, $$, lines, root } = await setup({ at: '/rap/t2', data: HAI_DANG });
    expect([text($('main h1')), text($('main .ad-head .cb-badge')), text($('main .ad-head .ad-mono'))]).toEqual(['Rạp Hải Đăng', 'Đang hoạt động', 'hai-dang · tạo 18/11/2026']);
    expect($('main .ad-head app-tenant-mark')!.classList).toContain('is-lg');
    expect([text($('main .ad-head a')), $('main .ad-head a')!.getAttribute('href')]).toEqual(['Rạp', '/rap']);
    expect($$('main h2').map(text)).toEqual(['Thông tin', 'Merchant thanh toán thử nghiệm']);
    expect(Object.keys(lines())).toEqual(['Chủ rạp', 'Cụm rạp', 'Phòng chiếu', 'Nhân viên', 'Vé tháng này', 'Doanh thu tháng này', 'Màu thương hiệu']);
    expect(lines()).toMatchObject({ 'Cụm rạp': '1 · Hải Đăng Nha Trang', 'Vé tháng này': '3.215', 'Doanh thu tháng này': '289.350.000 ₫', 'Màu thương hiệu': '#f2542d → nút #d93b0c' });
    expect(lines()['Chủ rạp']).toContain('Hồ Bảo Trân · tran.ho@example.com');
    expect($('.ad-swatch')!.style.background).toBe('rgb(242, 84, 45)');
    expect(text(root)).toContain('HD-TEST-0192');
    expect(text(root)).toContain('Webhook 99,6% thành công');
    expect(text(root)).not.toContain('Địa chỉ nhận webhook');
    expect($$('main .ad-head button').map(text)).toEqual(['Khóa rạp']);
    expect($('.cb-skel, [aria-busy="true"], app-stale-banner, .cb-live, .ad-banner')).toBeNull();
  });

  it('đặt vé không trả lời: hai số là gạch, phần còn lại vẫn có', async () => {
    const { lines } = await setup({ at: '/rap/t2', data: { ...HAI_DANG, tenant: { ...HAI_DANG.tenant, ticketsThisMonth: null }, revenueThisMonth: null, webhooks: null } });
    expect(lines()).toMatchObject({ 'Vé tháng này': '—', 'Doanh thu tháng này': '—', 'Phòng chiếu': '4 phòng · 486 ghế' });
  });

  it('rạp vừa tạo: chưa có cụm, chưa có màu, số 0 vẫn là 0', async () => {
    const { lines, $ } = await setup({ data: tenantDetail({ tenant: tenant({ brandColor: null, ticketsThisMonth: 0 }) }) });
    expect(lines()).toMatchObject({ 'Cụm rạp': 'Chưa có cụm nào', 'Phòng chiếu': '0 phòng · 0 ghế', 'Vé tháng này': '0', 'Doanh thu tháng này': '0 ₫', 'Màu thương hiệu': '—' });
    expect($('.ad-swatch')).toBeNull();
  });

  it('tên rạp, tên cụm có thẻ HTML thì hiện nguyên chữ', async () => {
    const evil = '<img src=x onerror=alert(1)>';
    const { $, lines } = await setup({ data: tenantDetail({ tenant: tenant({ name: evil, brandColor: 'red;background:url(//x)' }), cinemas: [evil] }) });
    expect([text($('main h1')), lines()['Cụm rạp'], lines()['Màu thương hiệu'], $('main img')]).toEqual([evil, `1 · ${evil}`, '—', null]);
  });

  describe('đang tải và lỗi', () => {
    it('đang tải là khung xương', async () => {
      const { $ } = await setup({ data: null });
      expect([$('main [aria-busy="true"]'), $('main .cb-skel'), $('main .cb-state')].map(Boolean)).toEqual([true, true, false]);
    });

    it.each([
      ['không có rạp', 404],
      ['địa chỉ gõ sai', 400],
    ])('%s: nói không tìm thấy, có đường về danh sách', async (_, status) => {
      const { answer, $, $$, button } = await setup({ data: null });
      await answer('GET', url(), refuse(status));
      expect(text($('main .cb-state__title'))).toBe('Không tìm thấy rạp này');
      expect($$('main .cb-state a').map((a) => [text(a), a.getAttribute('href')])).toEqual([['Về danh sách rạp', '/rap']]);
      expect(button('Thử lại')).toBeUndefined();
    });

    it('server lỗi thì có Thử lại; 403 nói theo tài khoản nền tảng', async () => {
      const { answer, $, press, reply, lines } = await setup({ data: null });
      await answer('GET', url(), refuse(500));
      expect(text($('main .cb-state__desc'))).toBe('Máy chủ không phản hồi khi tải thông tin rạp (mã lỗi 500). Dữ liệu của bạn không bị ảnh hưởng.');
      await press('Thử lại');
      await answer('GET', url(), refuse(403));
      expect(text($('main .cb-state__desc'))).toBe('Tài khoản này không xem được thông tin rạp. Bạn đăng nhập bằng tài khoản chủ nền tảng nhé.');
      await press('Thử lại');
      await reply(tenantDetail());
      expect(lines()['Chủ rạp']).toContain('Trần Sen');
    });
  });

  describe('tự làm mới', () => {
    it('hỏi lại mỗi 60 giây', async () => {
      vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
      const { ctrl } = await setup();
      expect(ctrl.match(url())).toEqual([]);
      vi.advanceTimersByTime(59_999);
      expect(ctrl.match(url())).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(ctrl.match(url())).toHaveLength(1);
      vi.useRealTimers();
    });

    it('khóa đang hiện, hộp đang mở và focus ở nguyên; số thì đổi', async () => {
      const { newKey, again, key, lines, press, dialog, button } = await setup();
      await newKey();
      const more = tenantDetail({ tenant: tenant({ ticketsThisMonth: 13 }), webhooks: { sent: 1, total: 2 } });
      await again((r) => r.flush(more));
      expect([key(), lines()['Vé tháng này'], document.activeElement]).toEqual([SECRET, '13', button('Sao chép khóa bí mật')]);
      await press('Cấp lại mật khẩu tạm cho Trần Sen');
      const box = document.querySelector('.cb-dialog');
      for (const act of [(r: TestRequest) => r.flush(more), refuse(500), lose, lose]) await again(act);
      expect([dialog(), document.querySelector('.cb-dialog'), text(document.activeElement)]).toEqual(['Cấp lại mật khẩu cho Trần Sen?', box, 'Hủy']);
      await press('Hủy');
      expect(key()).toBe(SECRET);
    });

    it('mất mạng: dải báo, giữ số cũ làm mờ, khóa nút ghi; có mạng lại thì hết', async () => {
      const { again, $, button, lines, reply, settle } = await setup();
      setOnLine(false);
      window.dispatchEvent(new Event('offline'));
      await settle();
      await again(lose);
      expect([!!$('app-stale-banner'), lines()['Vé tháng này'], !!$('.is-old')]).toEqual([true, '12.480', true]);
      expect(['Tạo lại khóa', 'Cấp lại mật khẩu tạm cho Trần Sen'].map((l) => button(l)!.disabled)).toEqual([true, true]);
      setOnLine(true);
      button('Thử lại')!.click();
      await settle();
      await reply(tenantDetail());
      expect([$('app-stale-banner'), $('.is-old'), button('Tạo lại khóa')!.disabled]).toEqual([null, null, false]);
    });

    it('hộp đang mở không bị làm mờ theo số cũ', async () => {
      const { again, press, $$ } = await setup();
      setOnLine(false);
      await press('Tạo lại khóa');
      await again(lose);
      expect($$('.is-old').length).toBeGreaterThan(0);
      expect($$('.is-old .cb-dialog')).toEqual([]);
    });
  });

  describe('khóa và mở khóa rạp', () => {
    const LOCKED = tenantDetail({ tenant: tenant({ status: 'LOCKED' }) });
    const STRIP = 'Rạp đang bị khóa. Trang bán vé hiện “Rạp tạm ngưng bán vé online”, trang quản trị chỉ còn xem được. Vé đã bán vẫn soát được.';
    type Page = Awaited<ReturnType<typeof setup>>;
    const head = (t: Page) => [text(t.$('main .ad-head .cb-badge')), t.$$('main .ad-head button').map(text), text(t.$('main .ad-banner'))];
    /** Trả lời lượt đọc lại chi tiết và danh sách rạp sau khi đổi trạng thái. */
    const refreshed = async (t: Page, d: PlatformTenantDetail) => {
      t.one('GET', OVERVIEW_URL).flush(overview());
      await t.reply(d);
    };
    const typeSlug = async (t: Page) => {
      const box = t.$<HTMLInputElement>('.cb-dialog input')!;
      box.value = 'may-xanh';
      box.dispatchEvent(new Event('input'));
      await t.settle();
    };

    it('khóa: hỏi, gửi, xong thì có dải báo và nút Mở khóa; bấm Enter thừa không mở khóa lại', async () => {
      const t = await setup();
      expect(head(t)).toEqual(['Đang hoạt động', ['Khóa rạp'], '']);
      await t.press('Khóa rạp');
      expect(t.dialog()).toBe('Khóa Rạp Mây Xanh?');
      await typeSlug(t);
      await t.press('Khóa rạp');
      await t.answer('PATCH', url(), (r) => {
        expect(r.request.body).toEqual({ status: 'LOCKED' });
        r.flush(LOCKED.tenant);
      });
      // chưa đọc lại xong mà trang đã đúng
      expect([t.dialog(), head(t), document.activeElement]).toEqual(['', ['Đã khóa', ['Mở khóa'], STRIP], t.$('main .ad-banner')]);
      await refreshed(t, LOCKED);
      expect(head(t)).toEqual(['Đã khóa', ['Mở khóa'], STRIP]);
      expect(document.activeElement).toBe(t.$('main .ad-banner'));
      expect(t.toasts.toasts().map((x) => x.message)).toEqual(['Đã khóa Rạp Mây Xanh']);
    });

    it('Hủy: đóng hộp, focus về nút Khóa rạp; mở lại thì ô gõ trống', async () => {
      const t = await setup();
      await t.press('Khóa rạp');
      await typeSlug(t);
      await t.press('Hủy');
      expect([t.dialog(), document.activeElement]).toEqual(['', t.button('Khóa rạp')]);
      await t.press('Khóa rạp');
      expect(t.$<HTMLInputElement>('.cb-dialog input')!.value).toBe('');
    });

    it('mở khóa: không hỏi, bấm hai lần gửi một lần, xong thì hết dải và focus ở nút Khóa rạp', async () => {
      const t = await setup({ data: LOCKED });
      expect(head(t)).toEqual(['Đã khóa', ['Mở khóa'], STRIP]);
      const open = t.button('Mở khóa')!;
      open.focus();
      open.click();
      open.click();
      await t.settle();
      expect([t.dialog(), open.disabled]).toEqual(['', true]);
      await t.answer('PATCH', url(), (r) => {
        expect(r.request.body).toEqual({ status: 'ACTIVE' });
        r.flush(tenant());
      });
      // chưa đọc lại xong mà trang đã đúng
      expect([head(t), document.activeElement]).toEqual([['Đang hoạt động', ['Khóa rạp'], ''], t.button('Khóa rạp')]);
      await refreshed(t, tenantDetail());
      expect(head(t)).toEqual(['Đang hoạt động', ['Khóa rạp'], '']);
      expect([document.activeElement, t.toasts.toasts().map((x) => x.message)]).toEqual([t.button('Khóa rạp'), ['Đã mở khóa Rạp Mây Xanh']]);
    });

    describe('đọc lại sau khi đổi mà lỗi hoặc cũ thì trang vẫn đúng', () => {
      const lock = async (t: Page) => {
        await t.press('Khóa rạp');
        await typeSlug(t);
        await t.press('Khóa rạp');
      };
      const unlock = (t: Page) => t.press('Mở khóa');
      const cases: [string, PlatformTenantDetail, (t: Page) => Promise<void>, PlatformTenantDetail, unknown[]][] = [
        ['khóa', tenantDetail(), lock, LOCKED, ['Đã khóa', ['Mở khóa'], STRIP]],
        ['mở khóa', LOCKED, unlock, tenantDetail(), ['Đang hoạt động', ['Khóa rạp'], '']],
      ];

      it.each(cases)('%s xong mà đọc lại lỗi', async (_, before, act, after, want) => {
        const t = await setup({ data: before });
        await act(t);
        await t.answer('PATCH', url(), (r) => r.flush(after.tenant));
        await t.answer('GET', url(), refuse(500));
        expect([head(t), t.$<HTMLButtonElement>('main .ad-head button')!.disabled]).toEqual([want, false]);
      });

      it.each(cases)('%s mất phản hồi, hỏi lại thấy xong rồi mà lượt đọc sau đó lỗi', async (_, before, act, after, want) => {
        const t = await setup({ data: before });
        await act(t);
        await t.answer('PATCH', url(), lose);
        await t.reply(after);
        await t.answer('GET', url(), lose);
        expect(head(t)).toEqual(want);
      });

      it.each(cases)('%s lúc nhịp hỏi trước đó chưa trả lời: bản cũ không đè lên', async (_, before, act, after, want) => {
        const t = await setup({ data: before });
        window.dispatchEvent(new Event('online'));
        await t.settle();
        const old = t.one('GET', url());
        await act(t);
        await t.answer('PATCH', url(), (r) => r.flush(after.tenant));
        if (!old.cancelled) old.flush(before);
        await t.settle();
        expect([head(t), old.cancelled]).toEqual([want, true]);
        await t.reply(after);
        expect(head(t)).toEqual(want);
      });
    });

    describe('phiên tự làm mới mà vẫn là mình', () => {
      it('hộp khóa: chữ đang gõ còn nguyên, đang gửi cũng không đóng, xong thì trang đúng ngay', async () => {
        const t = await setup();
        await t.press('Khóa rạp');
        await typeSlug(t);
        await t.renewSession();
        expect([t.dialog(), t.$<HTMLInputElement>('.cb-dialog input')?.value]).toEqual(['Khóa Rạp Mây Xanh?', 'may-xanh']);
        await t.press('Khóa rạp');
        const r = t.one('PATCH', url());
        await t.renewSession();
        expect(t.dialog()).toBe('Khóa Rạp Mây Xanh?');
        r.flush(LOCKED.tenant);
        await t.settle();
        expect([t.dialog(), head(t)]).toEqual(['', ['Đã khóa', ['Mở khóa'], STRIP]]);
      });

      it('đang mở khóa: nút vẫn khóa tới khi xong', async () => {
        const t = await setup({ data: LOCKED });
        await t.press('Mở khóa');
        const r = t.one('PATCH', url());
        await t.renewSession();
        expect(t.$$<HTMLButtonElement>('main .ad-head button').map((b) => b.disabled)).toEqual([true]);
        r.flush(tenant());
        await t.settle();
        expect(head(t)).toEqual(['Đang hoạt động', ['Khóa rạp'], '']);
      });
    });

    describe('người khác đăng nhập ngay tại trang đang mở', () => {
      it('hộp khóa đang mở thì đóng', async () => {
        const t = await setup();
        await t.press('Khóa rạp');
        await typeSlug(t);
        await t.switchUser();
        expect([t.dialog(), head(t)[1]]).toEqual(['', ['Khóa rạp']]);
      });

      it('đang mở khóa: nút bấm lại được ngay, kết quả của người trước không nói gì', async () => {
        const t = await setup({ data: LOCKED });
        await t.press('Mở khóa');
        const r = t.one('PATCH', url());
        await t.switchUser();
        expect(t.button('Mở khóa')!.disabled).toBe(false);
        r.flush(tenant());
        await t.settle();
        expect(t.toasts.toasts()).toEqual([]);
      });
    });

    it('mở khóa mất phản hồi mà đã mở: coi là xong', async () => {
      const t = await setup({ data: LOCKED });
      await t.press('Mở khóa');
      await t.answer('PATCH', url(), lose);
      await t.reply(tenantDetail());
      expect(t.toasts.toasts()).toMatchObject([{ tone: 'success', message: 'Đã mở khóa Rạp Mây Xanh' }]);
      await refreshed(t, tenantDetail());
      expect(head(t)).toEqual(['Đang hoạt động', ['Khóa rạp'], '']);
    });

    it('mở khóa mà chưa đồng bộ: nói lý do, rạp vẫn khóa, bấm lại được', async () => {
      const t = await setup({ data: LOCKED });
      await t.press('Mở khóa');
      await t.answer('PATCH', url(), refuse(502, 'SYNC_FAILED'));
      await t.reply(LOCKED);
      expect(t.toasts.toasts()).toMatchObject([{ tone: 'danger', message: 'Dịch vụ đặt vé chưa nhận nên chưa mở khóa được. Bạn bấm lại nhé.' }]);
      expect([head(t)[1], document.activeElement]).toEqual([['Mở khóa'], t.button('Mở khóa')]);
      await t.press('Mở khóa');
      t.one('PATCH', url());
    });

    it('rời trang lúc đang mở khóa: thông báo giữ', async () => {
      const t = await setup({ data: LOCKED });
      await t.press('Mở khóa');
      const r = t.one('PATCH', url());
      await t.go('/rap/moi');
      r.error(new ProgressEvent('error'));
      await t.settle();
      await t.reply(LOCKED);
      expect(t.toasts.toasts()).toMatchObject([{ title: 'Rạp Mây Xanh', message: 'Mất kết nối mạng nên chưa mở khóa được.', action: 'Mở rạp', duration: 0 }]);
    });

    it('sang rạp khác lúc hộp khóa đang mở hoặc đang gửi: hộp mất, rạp mới bấm được bình thường', async () => {
      const t = await setup();
      await t.press('Khóa rạp');
      await typeSlug(t);
      await t.press('Khóa rạp');
      const r = t.one('PATCH', url());
      await t.go('/rap/t2');
      await t.reply(HAI_DANG);
      expect([t.dialog(), t.button('Khóa rạp')!.disabled]).toEqual(['', false]);
      r.flush(LOCKED.tenant);
      await t.settle();
      expect([head(t)[0], t.toasts.toasts().map((x) => x.message)]).toEqual(['Đang hoạt động', ['Đã khóa Rạp Mây Xanh']]);
    });

    it('người khác khóa lúc hộp còn mở: hộp đóng, thấy dải báo', async () => {
      const t = await setup();
      await t.press('Khóa rạp');
      await t.again((r) => r.flush(LOCKED));
      expect(t.dialog()).toBe('');
      await t.reply(LOCKED);
      expect([head(t), document.activeElement]).toEqual([['Đã khóa', ['Mở khóa'], STRIP], t.$('main .ad-banner')]);
      expect(t.toasts.toasts().map((x) => x.message)).toEqual(['Rạp Mây Xanh đã được khóa']);
    });

    it('mất mạng thì khóa cả hai nút', async () => {
      for (const [data, label] of [[tenantDetail(), 'Khóa rạp'], [LOCKED, 'Mở khóa']] as const) {
        const t = await setup({ data });
        setOnLine(false);
        await t.again(lose);
        expect([label, t.button(label)!.disabled]).toEqual([label, true]);
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        Reflect.deleteProperty(navigator, 'onLine');
      }
    });
  });

  describe('chuyển rạp', () => {
    it('rạp này sang rạp khác: số và khóa của rạp cũ mất ngay, trả lời muộn không lẫn vào', async () => {
      const t = await setup();
      await t.newKey();
      window.dispatchEvent(new Event('online'));
      await t.settle();
      const late = t.one('GET', url());
      await t.go('/rap/t2');
      expect([t.router.url, text(t.$('main h1')), t.leaked()]).toEqual(['/rap/t2', 'Chi tiết rạp', false]);
      late.flush(tenantDetail());
      await t.settle();
      expect(text(t.$('main h1'))).toBe('Chi tiết rạp');
      await t.reply(HAI_DANG);
      expect([text(t.$('main h1')), t.key(), t.button('Hiện khóa bí mật')]).toEqual(['Rạp Hải Đăng', '••••••••••••••••', undefined]);
    });

    it('đang tạo lại khóa mà sang rạp khác: khóa không hiện ở rạp mới, có lời nhắc của rạp cũ', async () => {
      const t = await setup();
      const r = await t.regenerate();
      await t.go('/rap/t2');
      await t.reply(HAI_DANG);
      r.flush({ merchantCode: 'MSENHONG1', secret: SECRET });
      await t.settle();
      expect([t.key(), t.leaked(), t.toasts.toasts().map((x) => x.title)]).toEqual(['••••••••••••••••', false, ['Khóa bí mật của Rạp Mây Xanh']]);
    });

    it('đăng xuất khi khóa đang hiện: không còn ở đâu, không có lời nhắc', async () => {
      const t = await setup();
      await t.newKey();
      void t.session.logout();
      await t.go('/dang-nhap');
      await vi.waitFor(() => expect(t.router.url).toBe('/dang-nhap'));
      expect([t.leaked(), t.toasts.toasts()]).toEqual([false, []]);
    });
  });

  it('đăng xuất khi khóa chưa đồng bộ: hỏi lại trước, vì thông báo cũng mất theo phiên', async () => {
    const t = await setup();
    lose(await t.regenerate());
    await t.settle();
    t.$('.ad-top button[aria-expanded]')!.click();
    await t.settle();
    await t.press('Đăng xuất');
    expect([t.session.state(), text(t.$('.cb-dialog__desc'))]).toEqual([
      'in',
      'Chưa rõ đã tạo lại chưa. Bạn bấm Đồng bộ lại để ba nơi dùng cùng một khóa. Rời trang này thì mất các thay đổi vừa làm.',
    ]);
    await t.press('Ở lại');
    expect([t.router.url, !!t.button('Đồng bộ lại')]).toEqual(['/rap/t1', true]);
    // Sang trang khác trong khung thì không hỏi: lời nhắc đi theo ở thông báo.
    await t.go('/rap/moi');
    expect([t.router.url, t.toasts.toasts().length]).toEqual(['/rap/moi', 1]);
  });

  describe('?cap-lai=1', () => {
    it('mở sẵn hộp mời cấp lại, xóa khỏi địa chỉ; tải lại trang thì không mở lại', async () => {
      const t = await setup({ at: '/rap/t1?cap-lai=1' });
      expect([t.dialog(), t.router.url]).toEqual(['Cấp lại mật khẩu cho Trần Sen?', '/rap/t1']);
      const path = TestBed.inject(Location).path();
      TestBed.resetTestingModule();
      document.body.replaceChildren();
      expect((await setup({ at: path })).dialog()).toBe('');
    });

    it('chưa tải được rạp thì giữ lại trong địa chỉ, Thử lại được là mời', async () => {
      const t = await setup({ at: '/rap/t1?cap-lai=1', data: null });
      await t.answer('GET', url(), refuse(500));
      expect(t.router.url).toBe('/rap/t1?cap-lai=1');
      await t.press('Thử lại');
      await t.reply(tenantDetail());
      expect([t.dialog(), t.router.url]).toEqual(['Cấp lại mật khẩu cho Trần Sen?', '/rap/t1']);
    });

    it('chủ rạp đã đổi mật khẩu thì không mời', async () => {
      const t = await setup({ at: '/rap/t2?cap-lai=1', data: HAI_DANG });
      expect([t.dialog(), t.router.url]).toEqual(['', '/rap/t2']);
    });
  });
});
