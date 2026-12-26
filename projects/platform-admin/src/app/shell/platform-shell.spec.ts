import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { DestroyRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, PlatformOverview, staffAuthInterceptor } from '@cinema/api-client';
import { SessionStore, UnsavedChanges } from '@cinema/staff';
import { AUTH, settle, tokens } from '@cinema/staff/testing';
import { routes } from '../app.routes';
import { GRAFANA_URL } from '../core/platform-app';
import { overview, OVERVIEW_URL, PLATFORM_USER } from '../core/platform.fixture';

const CHAOS = 'http://localhost:18084/admin/chaos';
const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

interface Options {
  url?: string;
  /** null: chưa trả lời. */
  data?: PlatformOverview | null;
  grafana?: string;
}

async function setup({ url = '/rap', data = overview(), grafana }: Options = {}) {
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
  const location = TestBed.inject(Location);
  const session = TestBed.inject(SessionStore);
  const login = session.login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, PLATFORM_USER));
  await login;
  await harness.navigateByUrl(url);

  const root = harness.fixture.nativeElement as HTMLElement;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const draw = async () => {
    await settle();
    await harness.fixture.whenStable();
  };
  const reply = async (o: PlatformOverview) => {
    ctrl.expectOne(OVERVIEW_URL).flush(o);
    await draw();
  };
  await draw();
  if (data) await reply(data);
  const links = () => $$<HTMLAnchorElement>('nav a');
  const link = (label: string) => links().find((a) => text(a).startsWith(label));
  const current = () => links().filter((a) => a.getAttribute('aria-current') === 'page').map(text);
  const badge = () => $('.ad-top .cb-badge');
  const box = () => $<HTMLInputElement>('input[aria-label="Tìm rạp"]')!;
  const type = (value: string) => {
    box().value = value;
    box().dispatchEvent(new Event('input'));
  };
  const enter = () => box().form!.requestSubmit();
  return { harness, root, ctrl, router, location, session, $, $$, draw, reply, links, link, current, badge, box, type, enter };
}

describe('PlatformShell', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  describe('menu', () => {
    it('ở máy mình, nút vặn đang tắt hẳn: chỉ có Rạp và Tạo rạp mới', async () => {
      const { $, $$, links } = await setup();
      expect($('nav')!.getAttribute('aria-label')).toBe('Quản trị nền tảng');
      expect(links().map((a) => [text(a), a.getAttribute('href')])).toEqual([
        ['Rạp', '/rap'],
        ['Tạo rạp mới', '/rap/moi'],
      ]);
      expect(links().every((a) => a.querySelector('svg.cb-icon'))).toBe(true);
      expect($$('.ad-navlabel')).toEqual([]);
    });

    it('chưa có số liệu thì menu vẫn dùng được', async () => {
      const { links } = await setup({ data: null });
      expect(links().map(text)).toEqual(['Rạp', 'Tạo rạp mới']);
    });

    it('nút vặn đang cho bật: có link mở thẻ mới, trang mở ra không điều khiển được trang này', async () => {
      const { link, links } = await setup({ data: overview({ chaos: { url: CHAOS, on: false } }) });
      const a = link('Nút vặn sự cố')!;
      expect([a.href, a.target, a.rel]).toEqual([CHAOS, '_blank', 'noopener']);
      expect(text(a)).toContain('mở ở thẻ mới');
      expect(links()).toHaveLength(3);
    });

    it('địa chỉ nút vặn không phải trang web thì không có link', async () => {
      const { links } = await setup({ data: overview({ chaos: { url: 'javascript:alert(1)', on: true } }) });
      expect(links().map(text)).toEqual(['Rạp', 'Tạo rạp mới']);
    });

    it('trên cụm có nhóm Theo dõi với Grafana mở thẻ mới', async () => {
      const { $$, link } = await setup({ grafana: 'https://grafana.x.vn' });
      expect($$('.ad-navlabel').map(text)).toEqual(['Theo dõi']);
      const a = link('Grafana')!;
      expect([a.getAttribute('href'), a.target, a.rel]).toEqual(['https://grafana.x.vn', '_blank', 'noopener']);
      expect(a.querySelector('svg[aria-label="mở Grafana ở thẻ mới"]')).not.toBeNull();
    });

    it('đánh dấu mục đang mở: trang của một rạp thuộc Rạp, Tạo rạp mới là mục riêng', async () => {
      const { $, current, harness, draw } = await setup();
      const shell = $('app-platform-shell');
      for (const [url, label] of [
        ['/rap', 'Rạp'],
        ['/rap?tim=may', 'Rạp'],
        ['/rap/moi', 'Tạo rạp mới'],
        ['/rap/t1', 'Rạp'],
        ['/rap/t1?cap-lai=1', 'Rạp'],
      ]) {
        await harness.navigateByUrl(url);
        await draw();
        expect(current(), url).toEqual([label]);
      }
      // khung giữ nguyên khi đổi trang
      expect($('app-platform-shell')).toBe(shell);
    });
  });

  it('tên nền tảng, lời nhắc màu tím, tài khoản; không đặt data-theme', async () => {
    const { $ } = await setup();
    expect([text($('.pf-logo')), text($('.ad-logo b')), text($('.ad-logo .ad-cap'))]).toEqual(['«»', '«Tên nền tảng»', 'Chủ nền tảng']);
    expect(text($('.ad-sidefoot'))).toBe('Màu tím là của nền tảng, để không nhầm với trang quản trị của một rạp.');
    expect(text($('.ad-top button[aria-expanded]'))).toBe('MKMinh KhoaChủ nền tảng');
    // data-theme khai lại --brand, che màu tím đặt ở <html>
    expect($('app-platform-shell [data-theme]')).toBeNull();
  });

  describe('nhãn tình trạng', () => {
    it('chưa có số thì không có nhãn, có rồi mới nói bình thường', async () => {
      const { badge, reply } = await setup({ data: null });
      expect(badge()).toBeNull();
      await reply(overview());
      expect(text(badge())).toBe('Hệ thống bình thường');
      expect(badge()!.classList).toContain('cb-badge--success');
    });

    it('đặt vé chưa đo xong đơn kẹt thì chưa có nhãn, lần hỏi sau có số thì hiện', async () => {
      const { badge, reply } = await setup({ data: overview({ stuck: null }) });
      expect(badge()).toBeNull();
      window.dispatchEvent(new Event('online'));
      await settle();
      await reply(overview());
      expect(text(badge())).toBe('Hệ thống bình thường');
    });

    it('đang bật sự cố thì nhãn trạng thái báo', async () => {
      const { $, badge } = await setup({ data: overview({ chaos: { url: CHAOS, on: true } }) });
      expect(text(badge())).toBe('Đang bật sự cố');
      expect(badge()!.classList).toContain('cb-badge--warning');
      // người dùng trình đọc màn hình cũng biết khi tình trạng đổi
      expect($('.ad-top [role="status"]')!.contains(badge())).toBe(true);
    });

    it.each<[string, (ctrl: HttpTestingController) => void]>([
      ['mất mạng', (ctrl) => ctrl.expectOne(OVERVIEW_URL).error(new ProgressEvent('error'))],
      ['máy chủ chưa có API này', (ctrl) => ctrl.expectOne(OVERVIEW_URL).flush({}, { status: 404, statusText: 'x' })],
    ])('hỏi lại lỗi (%s) thì bỏ nhãn cũ', async (_name, fail) => {
      const { ctrl, badge, draw } = await setup();
      expect(badge()).not.toBeNull();
      window.dispatchEvent(new Event('online'));
      await settle();
      fail(ctrl);
      await draw();
      expect(badge()).toBeNull();
    });
  });

  it('đổi trang con không hỏi lại số liệu', async () => {
    const { ctrl, harness, draw } = await setup();
    for (const url of ['/rap/moi', '/rap/t1', '/rap']) {
      await harness.navigateByUrl(url);
      await draw();
    }
    ctrl.expectNone(OVERVIEW_URL);
  });

  describe('tìm rạp', () => {
    it('ô tìm theo thiết kế, nằm trong vùng tìm kiếm', async () => {
      const { box } = await setup();
      expect(box().placeholder).toBe('Tìm rạp theo tên hoặc tên miền con…');
      expect([box().value, box().form!.getAttribute('role')]).toEqual(['', 'search']);
    });

    it('từ trang khác: gõ thì chưa đi đâu, Enter mới sang danh sách; Back về trang cũ, ô tìm trống', async () => {
      const { router, location, box, type, enter, draw } = await setup({ url: '/rap/t1' });
      type(' hải đăng ');
      await draw();
      expect(router.url).toBe('/rap/t1');
      enter();
      await draw();
      expect(router.parseUrl(router.url).queryParams).toEqual({ tim: 'hải đăng' });
      expect([location.path().split('?')[0], box().value]).toEqual(['/rap', ' hải đăng ']);
      location.back();
      await draw();
      expect([router.url, box().value]).toEqual(['/rap/t1', '']);
    });

    it('từ trang khác: ô trống mà Enter thì ở yên', async () => {
      const { router, type, enter, draw } = await setup({ url: '/rap/moi' });
      type('  ');
      enter();
      await draw();
      expect(router.url).toBe('/rap/moi');
    });

    it('từ trang khác: Enter rồi gõ tiếp lúc trang chưa mở xong thì không mất chữ', async () => {
      const { router, box, type, enter, draw } = await setup({ url: '/rap/t1' });
      type('hai');
      enter();
      type('hai d');
      await draw();
      expect([router.url, box().value]).toEqual(['/rap?tim=hai%20d', 'hai d']);
    });

    it('ở danh sách: gõ là địa chỉ đổi ngay, cả lần tìm chỉ là một bước lịch sử', async () => {
      const { router, location, box, type, draw } = await setup();
      for (const v of ['h', 'ha', 'hai']) {
        type(v);
        await draw();
        expect([router.url, box().value]).toEqual([`/rap?tim=${v}`, v]);
      }
      location.back();
      await draw();
      expect([router.url, box().value]).toEqual(['/rap', '']);
      location.forward();
      await draw();
      expect([router.url, box().value]).toEqual(['/rap?tim=hai', 'hai']);
    });

    it('gõ nhanh hơn chuyển trang: chữ cuối cùng thắng, kể cả khi xóa hết', async () => {
      const { router, box, type, draw } = await setup();
      type('h');
      type('ha');
      type('hai');
      await draw();
      expect([router.url, box().value]).toEqual(['/rap?tim=hai', 'hai']);
      type('m');
      type('');
      await draw();
      expect([router.url, box().value]).toEqual(['/rap', '']);
    });

    it('xóa ô tìm thì bỏ khỏi địa chỉ; dấu cách ở cuối giữ trong ô, không lên địa chỉ', async () => {
      const { router, box, type, enter, draw } = await setup({ url: '/rap?tim=may' });
      expect(box().value).toBe('may');
      type('may ');
      enter();
      await draw();
      expect([router.url, box().value]).toEqual(['/rap?tim=may', 'may ']);
      type('');
      await draw();
      expect(router.url).toBe('/rap');
    });

    it('gõ dở rồi bấm menu Rạp: ô trống theo danh sách đang hiện đủ', async () => {
      const { router, link, box, type, draw } = await setup({ url: '/rap/t1' });
      type('may');
      await draw();
      expect(box().value).toBe('may');
      link('Rạp')!.click();
      await draw();
      expect([router.url, box().value]).toEqual(['/rap', '']);
    });
  });

  it('Bỏ qua menu đưa focus vào nội dung', async () => {
    const { root, $ } = await setup();
    const skip = root.querySelector<HTMLAnchorElement>('app-platform-shell a')!;
    expect(text(skip)).toBe('Bỏ qua menu');
    skip.click();
    expect(document.activeElement).toBe($('main'));
  });

  describe('tài khoản', () => {
    const open = async (t: Awaited<ReturnType<typeof setup>>) => {
      const account = t.$<HTMLButtonElement>('.ad-top button[aria-expanded]')!;
      account.focus();
      account.click();
      await t.draw();
      return { account, logout: t.$$<HTMLButtonElement>('.ad-top button').find((b) => text(b) === 'Đăng xuất')! };
    };

    it('Đổi mật khẩu nhớ trang đang mở', async () => {
      const t = await setup({ url: '/rap?tim=may' });
      await open(t);
      t.$('#tai-khoan a')!.click();
      await t.draw();
      expect(t.router.url).toBe('/doi-mat-khau?tiep=%2Frap%3Ftim%3Dmay');
    });

    it('Đăng xuất: bấm đúp chỉ gửi một lần, về Đăng nhập', async () => {
      const t = await setup();
      const { logout } = await open(t);
      logout.click();
      logout.click();
      await t.draw();
      t.ctrl.expectOne(`${AUTH}/logout`);
      expect([t.session.state(), t.router.url]).toEqual(['out', '/dang-nhap']);
    });

    it('có thay đổi chưa lưu thì Đăng xuất hỏi trước', async () => {
      const t = await setup({ url: '/rap/moi' });
      const unsaved = TestBed.inject(UnsavedChanges);
      unsaved.track(signal(true), TestBed.inject(DestroyRef));
      const { account, logout } = await open(t);
      logout.click();
      await settle();
      expect([unsaved.asking(), t.session.state()]).toEqual([true, 'in']);
      expect([text(t.$('.cb-dialog__title')), text(document.activeElement)]).toEqual(['Bạn có thay đổi chưa lưu', 'Ở lại']);
      unsaved.answer(false);
      await t.draw();
      // nút Đăng xuất mất cùng menu nên focus về nút tài khoản
      expect(document.activeElement).toBe(account);
      expect([t.session.state(), t.router.url]).toEqual(['in', '/rap/moi']);
      const again = await open(t);
      again.logout.click();
      await settle();
      unsaved.answer(true);
      await t.draw();
      expect([t.session.state(), t.router.url]).toEqual(['out', '/dang-nhap']);
    });
  });
});
