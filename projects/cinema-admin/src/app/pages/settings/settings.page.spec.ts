import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, RapSettings, staffAuthInterceptor, StaffRole, TenantInfo } from '@cinema/api-client';
import { IMAGE_SIZE, ImageSize, SessionStore, unsavedGuard } from '@cinema/staff';
import { AUTH, flushStart, tokens } from '@cinema/staff/testing';
import { deriveBrand, ToastService } from '@cinema/ui';
import { routes } from '../../app.routes';
import { CINEMAS, CINEMAS_URL, flushRap, KEY, TENANT, TENANT_URL } from '../../core/rap.fixture';
import { RapStore } from '../../core/rap.store';
import { AdminShell } from '../../shell/admin-shell';
import { NO_REFUNDS } from '../orders/orders.fixture';
import { media, MEDIA_URL, rapSettings, SETTINGS_URL } from './settings.fixture';
import { SettingsPage } from './settings.page';

const RULE = 'Mã màu gồm 6 ký tự 0–9, A–F';
const SEATS_RULE = 'Số ghế từ 1 đến 10';
const AA_BLUE = 'Chữ trên nút đạt 4,6 : 1, đủ chuẩn AA. Ở cả nền sáng và nền tối, nút được chỉnh thành #2073df để đọc rõ.';
const LATER = 'Mất kết nối mạng nên chưa lưu được. Bạn bấm lưu lại nhé.';
const UNKNOWN = 'Mất kết nối mạng, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa nhé.';
const SAVE = 'Lưu cài đặt';

@Component({ template: '' })
class Blank {}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = 'X', message = 'x', details = {}) => (r: TestRequest) => r.flush({ code, message, details }, { status, statusText: 'x' });
const image = (name: string, type = 'image/png') => new File(['x'], name, { type });
const html = document.documentElement;
/** Màu đang áp cho cả khung quản trị. */
const frameInk = () => html.style.getPropertyValue('--brand-ink');
const ink = (hex: string) => deriveBrand(hex, 'light')['brand-ink'];

/** Tab khác đăng nhập rạp khác: lần làm mới phiên của tab này nhận phiên đó. */
const switchTenant = async (session: SessionStore, ctrl: HttpTestingController) => {
  const again = session.refresh();
  await new Promise((x) => setTimeout(x));
  ctrl.expectOne(`${AUTH}/refresh`).flush(tokens(5, { id: 'u9', tenantId: 't9', roles: ['TENANT_OWNER'] }));
  await again;
};

/** Trang nằm trong khung thật, để thấy logo ở thanh bên và hộp hỏi khi rời trang. */
async function setup(size: ImageSize = async () => ({ w: 512, h: 512 })) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: '', component: AdminShell, children: [{ path: 'cai-dat', component: SettingsPage, canDeactivate: [unsavedGuard] }, { path: '**', component: Blank }] },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: IMAGE_SIZE, useValue: size },
      NO_REFUNDS,
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const rap = TestBed.inject(RapStore);
  const session = TestBed.inject(SessionStore);
  const login = session.login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles: ['TENANT_OWNER'] }));
  await login;
  const load = rap.load();
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush(CINEMAS);
  await load;

  const root = harness.fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  /** Không dùng whenStable(): đang hỏi lúc rời trang thì lần chuyển trang còn treo. */
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r));
      harness.detectChanges();
    }
  };
  const one = (method: string, url: string) => {
    const list = ctrl.match((r) => r.method === method && r.url === url);
    expect(list.map((r) => `${r.request.method} ${r.request.url}`)).toEqual([`${method} ${url}`]);
    return list[0];
  };
  /** Các lời gọi đang chờ, trừ lượt đã bỏ. */
  const calls = () => ctrl.match(() => true).filter((r) => !r.cancelled).map((r) => `${r.request.method} ${r.request.url}`);
  const after = async (act: (r: TestRequest) => void, r: TestRequest) => {
    act(r);
    await settle();
  };
  /** Trả lời lời gọi đọc cài đặt đang chờ. */
  const read = (now: Partial<RapSettings> = {}) => after((r) => r.flush(rapSettings(now)), one('GET', SETTINGS_URL));
  const put = () => one('PUT', SETTINGS_URL);
  /** Server nhận lần lưu: trả `now`, rồi khung tải lại rạp. */
  const stored = async (r: TestRequest, now: Partial<RapSettings>, tenant: Partial<TenantInfo> = {}) => {
    await after((x) => x.flush(rapSettings(now)), r);
    await after((x) => x.flush({ ...TENANT, ...tenant }), one('GET', TENANT_URL));
  };
  const boot = async (now?: Partial<RapSettings>) => {
    await harness.navigateByUrl('/cai-dat');
    await settle();
    await read(now);
  };
  const button = (label: string) => $$<HTMLButtonElement>('button').find((b) => text(b) === label);
  const press = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled]).toEqual([label, false]);
    b!.focus();
    b!.click();
    await settle();
  };
  const field = (label: string) => $$('.cb-field').find((f) => text(f.querySelector('label')) === label)!;
  const hold = () => field('Thời gian giữ ghế').querySelector('select')!;
  const seats = () => field('Số ghế tối đa mỗi lượt').querySelector('input')!;
  const hex = () => $<HTMLInputElement>('input[aria-label="Mã màu"]')!;
  const picker = () => $<HTMLInputElement>('input[type="color"]')!;
  const online = () => $<HTMLButtonElement>('[role="switch"]')!;
  const isOn = () => online().getAttribute('aria-checked') === 'true';
  const flip = async () => {
    online().click();
    await settle();
  };
  /** Gõ như người dùng: ô đang có focus, rời ô khi `leave`. */
  const type = async (el: HTMLInputElement, value: string, leave = true) => {
    el.focus();
    el.value = value;
    el.setSelectionRange(value.length, value.length);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    if (leave) el.blur();
    await settle();
  };
  const pickHold = async (minutes: number) => {
    hold().value = String(minutes);
    hold().dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  };
  const pickFile = async (file: File) => {
    const input = $<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  const error = (el: HTMLElement) => (el.getAttribute('aria-invalid') === 'true' ? text(document.getElementById(el.getAttribute('aria-describedby')!)) : '');
  const swatches = () => $$<HTMLButtonElement>('[role="radiogroup"][aria-label="Màu gợi ý"] [role="radio"]');
  const chosen = () => swatches().filter((s) => s.getAttribute('aria-checked') === 'true').map((s) => s.getAttribute('aria-label'));
  const report = () => text($('.st-report'));
  /** Màu nút ở khung xem trước. */
  const shown = () => $('app-shop-preview [data-theme="dark"]')!.style.getPropertyValue('--brand');
  const logos = () => ['.st-logo img', 'app-shop-preview .sp-logo', '.ad-logo img'].map((sel) => $(sel)?.getAttribute('src') ?? null);
  const alert = () => text($('.st-failure'));
  const logoError = () => text($('.st-logo-error'));
  const toasts = () => TestBed.inject(ToastService).toasts().map((t) => [t.tone, t.message]);
  const dialog = () => [text($('.cb-dialog__title')), text($('.cb-dialog__desc'))];
  const leave = async (url = '/phim') => {
    void router.navigateByUrl(url);
    await settle();
  };
  return {
    harness, ctrl, router, session, $, $$, settle, one, calls, after, read, put, stored, boot, button, press, field, hold, seats, hex, picker, online, isOn, flip, type, pickHold, pickFile, error,
    swatches, chosen, report, shown, logos, alert, logoError, toasts, dialog, leave,
  };
}

describe('SettingsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    html.setAttribute('data-theme', 'light');
  });
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    html.removeAttribute('data-theme');
    html.removeAttribute('style');
  });

  describe('xem cài đặt', () => {
    it('đủ chữ, đủ ô như bản thiết kế', async () => {
      const { harness, settle, read, $, $$, button, field, hold, seats, hex, picker, online, isOn, swatches, chosen, report, shown } = await setup();
      await harness.navigateByUrl('/cai-dat');
      await settle();
      expect([$('[aria-busy="true"]') !== null, button(SAVE)]).toEqual([true, undefined]);
      await read();
      expect([$('[aria-busy="true"]'), text($('h1')), text($('.ad-sub'))]).toEqual([null, 'Cài đặt rạp', 'Áp dụng cho trang bán vé của mọi cụm thuộc Rạp Mây Xanh.']);
      expect($$('section h2').map(text)).toEqual(['Thương hiệu', 'Bán vé online']);
      expect([text($('.st-logo')), text($('.st-logo-row b')), text($('.st-logo-row .ad-cap'))]).toEqual([
        'MX', 'Logo', 'PNG, JPG hoặc WebP nền trong, tối thiểu 256 × 256 px, tối đa 2 MB. Chưa có logo thì hiện chữ viết tắt trên màu thương hiệu.',
      ]);
      expect([button('Tải logo')!.disabled, button('Xóa')]).toEqual([false, undefined]);
      expect(text($('.st-color-head'))).toBe('Màu thương hiệuChỉ cần 1 màu, hệ thống tự suy ra các sắc độ');
      expect(swatches().map((s) => [s.getAttribute('aria-label'), s.tabIndex])).toEqual([['Xanh dương', 0], ['Cam đỏ', -1], ['Xanh ngọc', -1], ['Tím', -1], ['Đỏ', -1], ['Vàng chanh', -1]]);
      expect([chosen(), hex().value, text(hex().closest('.cb-field__control')), picker().value, report()]).toEqual([['Xanh dương'], '2f80ed', '#', '#2f80ed', AA_BLUE]);
      expect([[...hold().options].map(text), text(hold().selectedOptions[0]), text(field('Thời gian giữ ghế').querySelector('.cb-field__hint'))]).toEqual([
        ['5 phút', '7 phút', '10 phút', '15 phút'], '10 phút', 'Khách phải bấm thanh toán trong thời gian này',
      ]);
      const box = field('Số ghế tối đa mỗi lượt');
      expect([seats().value, seats().inputMode, text(box.querySelector('.cb-field__affix')), text(box.querySelector('.cb-field__hint'))]).toEqual(['8', 'numeric', 'ghế', 'Từ 1 đến 10']);
      expect([isOn(), text(online())]).toEqual([true, 'Đang mở bán vé onlineTắt khi cần tạm ngưng: trang bán vé chỉ hiện thông báo tạm ngưng, khách vẫn tra cứu được vé đã mua.']);
      expect([text($('aside.st-preview b')), text($('aside.st-preview .ad-mono')), shown()]).toEqual(['Xem trước trang bán vé', 'may-xanh', '#2073df']);
      expect([button(SAVE)!.disabled, $('app-shop-preview [data-theme]') !== null]).toEqual([true, true]);
    });

    it('chỉ đọc một lần: để lâu, mất mạng rồi có lại cũng không tự hỏi, chữ đang gõ còn nguyên', async () => {
      vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
      const { boot, calls, settle, type, seats } = await setup();
      await boot();
      await type(seats(), '6', false);
      vi.advanceTimersByTime(30 * 60_000);
      for (const e of ['offline', 'online']) window.dispatchEvent(new Event(e));
      document.dispatchEvent(new Event('visibilitychange'));
      await settle();
      expect([calls(), seats().value]).toEqual([[], '6']);
    });

    it('rạp chưa có màu, chưa có logo: nói rõ, lưu ô khác không ghi màu mặc định vào', async () => {
      const { boot, hex, chosen, report, swatches, shown, press, pickHold, read, put, stored, error } = await setup();
      await boot({ brandColor: null });
      expect([hex().value, chosen(), report(), shown()]).toEqual(['', [], 'Rạp chưa đặt màu, trang bán vé đang dùng màu mặc định.', '']);
      // vẫn vào được nhóm màu bằng Tab
      expect(swatches().map((s) => s.tabIndex)).toEqual([0, -1, -1, -1, -1, -1]);
      await pickHold(15);
      await press(SAVE);
      expect(error(hex())).toBe('');
      await read({ brandColor: null });
      const r = put();
      expect(r.request.body).toEqual({ logoUrl: null, brandColor: null, holdMinutes: 15, maxSeatsPerHold: 8 });
      await stored(r, { brandColor: null, holdMinutes: 15 }, { brandColor: null });
      expect(hex().value).toBe('');
    });

    it('rạp chưa có màu: gõ dở rồi xóa hết thì về như cũ', async () => {
      const { boot, hex, type, error, report, button, shown } = await setup();
      await boot({ brandColor: null });
      await type(hex(), 'f2542d');
      expect([shown(), button(SAVE)!.disabled]).toEqual(['#d93b0c', false]);
      await type(hex(), '');
      expect([error(hex()), report(), shown(), button(SAVE)!.disabled]).toEqual(['', 'Rạp chưa đặt màu, trang bán vé đang dùng màu mặc định.', '', true]);
    });

    it('thời gian giữ ngoài danh sách vẫn hiện và giữ được', async () => {
      const { boot, hold, seats, type, press, read, put } = await setup();
      await boot({ holdMinutes: 12 });
      expect([[...hold().options].map(text), hold().value]).toEqual([['5 phút', '7 phút', '10 phút', '12 phút', '15 phút'], '12']);
      await type(seats(), '6');
      await press(SAVE);
      await read({ holdMinutes: 12 });
      expect(put().request.body).toMatchObject({ holdMinutes: 12, maxSeatsPerHold: 6 });
    });

    it('server lỗi lúc mở trang thì Thử lại được', async () => {
      const { harness, settle, after, one, $, press, read, seats } = await setup();
      await harness.navigateByUrl('/cai-dat');
      await settle();
      await after(refuse(503, 'HTTP_503'), one('GET', SETTINGS_URL));
      expect(text($('.cb-state__desc'))).toBe('Máy chủ không phản hồi khi tải cài đặt rạp (mã lỗi 503). Dữ liệu của bạn không bị ảnh hưởng.');
      await press('Thử lại');
      await read();
      expect(seats().value).toBe('8');
    });
  });

  describe('màu thương hiệu', () => {
    it.each([['2F80ED', '2F80ED', '#2f80ed'], [' #f2542d \n', 'f2542d', '#f2542d'], ['color: #12A594;', '12A594', '#12a594']])('dán %j: ô chữ, bảng màu, khung xem trước khớp nhau', async (value, box, color) => {
      const { boot, hex, type, picker, shown, report, chosen } = await setup();
      await boot({ brandColor: '#8e4ec6' });
      await type(hex(), value, false);
      expect([hex().value, picker().value, shown()]).toEqual([box, color, deriveBrand(color, 'dark').brand]);
      expect(report()).toContain('đủ chuẩn AA');
      expect(chosen()).toHaveLength(1);
    });

    it('chọn trên bảng màu của trình duyệt thì ô chữ đổi theo', async () => {
      const { boot, hex, picker, settle, shown, chosen } = await setup();
      await boot();
      picker().value = '#123456';
      picker().dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      expect([hex().value, shown(), chosen()]).toEqual(['123456', deriveBrand('#123456', 'dark').brand, []]);
    });

    it('màu gợi ý: bấm hoặc phím mũi tên', async () => {
      const { boot, swatches, settle, hex, chosen, press, read, put } = await setup();
      await boot();
      swatches()[1].click();
      await settle();
      expect([hex().value, chosen()]).toEqual(['f2542d', ['Cam đỏ']]);
      swatches()[1].focus();
      swatches()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await settle();
      expect([hex().value, chosen(), document.activeElement === swatches()[2], swatches().map((s) => s.tabIndex)]).toEqual(['12a594', ['Xanh ngọc'], true, [-1, -1, 0, -1, -1, -1]]);
      await press(SAVE);
      await read();
      expect(put().request.body.brandColor).toBe('#12a594');
    });

    it('mã dở dang: đang gõ thì nhắc nhẹ, rời ô mới báo lỗi; không lưu được; khung xem trước giữ màu trước đó', async () => {
      const { boot, hex, type, error, report, $, shown, press, calls } = await setup();
      await boot();
      await type(hex(), '#2f8', false);
      expect([hex().value, error(hex()), report(), $('.st-report')!.className.includes('info'), shown()]).toEqual(['2f8', '', RULE, true, '#2073df']);
      hex().blur();
      await press(SAVE);
      expect([error(hex()), $('.st-report'), document.activeElement === hex(), calls(), shown()]).toEqual([RULE, null, true, [], '#2073df']);
      await type(hex(), 'f2542d', false);
      expect([error(hex()), shown()]).toEqual(['', '#d93b0c']);
    });

    it('gõ vào giữa mã: con trỏ ở lại đúng chỗ', async () => {
      const { boot, hex, settle } = await setup();
      await boot();
      const el = hex();
      el.focus();
      // xóa "80" rồi dán "#1 1" vào giữa
      el.value = '2f#1 1ed';
      el.setSelectionRange(6, 6);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      expect([el.value, el.selectionStart]).toEqual(['2f11ed', 4]);
    });

    it('đổi màu: khung xem trước và ô logo đổi ngay, khung quản trị thì không', async () => {
      const { boot, hex, type, shown, $ } = await setup();
      await boot();
      const before = html.getAttribute('style');
      await type(hex(), 'f2542d');
      expect([shown(), $('.st-logo')!.style.getPropertyValue('--brand')]).toEqual(['#d93b0c', '#d93b0c']);
      expect([html.getAttribute('style'), html.getAttribute('data-theme'), frameInk()]).toEqual([before, 'light', ink('#2f80ed')]);
    });
  });

  describe('bán vé online', () => {
    it.each([true, false])('rạp bị khóa: công tắc vẫn đúng lựa chọn của chủ rạp (%s), không theo trang khách đang ngưng bán', async (on) => {
      const { ctrl, boot, isOn } = await setup();
      const rap = TestBed.inject(RapStore);
      const p = rap.refreshTenant();
      ctrl.expectOne(TENANT_URL).flush({ ...TENANT, onlineSalesEnabled: false, locked: true });
      await p;
      await boot({ onlineSalesEnabled: on });
      expect([rap.locked(), isOn()]).toEqual([true, on]);
    });

    it('chỉ đổi màu thì không gửi cờ bán online', async () => {
      const { boot, hex, type, press, read, put, stored, isOn, dialog } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      // tab khác đã tắt bán online từ trước
      await read({ onlineSalesEnabled: false });
      expect(dialog()[0]).toBe('');
      const r = put();
      expect(r.request.body).toEqual({ logoUrl: null, brandColor: '#f2542d', holdMinutes: 10, maxSeatsPerHold: 8 });
      await stored(r, { brandColor: '#f2542d', onlineSalesEnabled: false }, { brandColor: '#f2542d' });
      expect(isOn()).toBe(false);
    });

    it('tab khác tắt đúng lúc đang gửi: trang hiện theo server trả về', async () => {
      const { boot, hex, type, press, read, put, stored, isOn, button } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      await read();
      const r = put();
      expect('onlineSalesEnabled' in r.request.body).toBe(false);
      await stored(r, { brandColor: '#f2542d', onlineSalesEnabled: false });
      expect([isOn(), button(SAVE)!.disabled]).toEqual([false, true]);
    });

    it('gạt rồi gạt lại thì không gửi cờ, không hỏi', async () => {
      const { boot, flip, seats, type, press, read, put, dialog, button } = await setup();
      await boot();
      await flip();
      await flip();
      expect(button(SAVE)!.disabled).toBe(true);
      await type(seats(), '6');
      await press(SAVE);
      await read({ onlineSalesEnabled: false });
      expect(dialog()[0]).toBe('');
      expect(put().request.body).toEqual({ logoUrl: null, brandColor: '#2f80ed', holdMinutes: 10, maxSeatsPerHold: 6 });
    });

    it('tắt thì hỏi; Để sau không gửi gì, kể cả thay đổi khác', async () => {
      const { boot, flip, seats, type, press, read, calls, dialog, isOn, $, button, toasts } = await setup();
      await boot();
      await flip();
      await type(seats(), '6');
      await press(SAVE);
      await read();
      expect(dialog()).toEqual([
        'Tạm ngưng bán vé online?', 'Khách không đặt được vé ở mọi cụm cho tới khi bạn bật lại. Quầy vẫn bán, đơn đang chờ thanh toán vẫn trả được.',
      ]);
      expect([text(document.activeElement), calls()]).toEqual(['Để sau', []]);
      await press('Để sau');
      expect([$('.cb-dialog'), calls(), toasts(), isOn(), seats().value]).toEqual([null, [], [], false, '6']);
      expect([button(SAVE)!.disabled, document.activeElement === button(SAVE)]).toEqual([false, true]);
    });

    it('đồng ý Tạm ngưng: gửi cờ kèm thay đổi khác, bấm đúp chỉ gửi một lần', async () => {
      const { boot, flip, seats, type, press, read, put, stored, button, settle, toasts, isOn } = await setup();
      await boot();
      await flip();
      await type(seats(), '6');
      await press(SAVE);
      await read();
      const yes = button('Tạm ngưng')!;
      yes.click();
      yes.click();
      await settle();
      await read();
      const r = put();
      expect(r.request.body).toEqual({ logoUrl: null, brandColor: '#2f80ed', holdMinutes: 10, maxSeatsPerHold: 6, onlineSalesEnabled: false });
      await stored(r, { maxSeatsPerHold: 6, onlineSalesEnabled: false });
      expect([toasts(), isOn()]).toEqual([[['success', 'Đã lưu cài đặt']], false]);
    });

    describe('hộp hỏi để mở lâu rồi mới bấm Tạm ngưng', () => {
      const ask = async () => {
        const t = await setup();
        await t.boot();
        await t.flip();
        await t.type(t.seats(), '6');
        await t.press(SAVE);
        await t.read();
        await t.press('Tạm ngưng');
        return t;
      };

      it('đọc bản mới rồi mới gửi: ô tab khác vừa lưu giữ nguyên, không hỏi lần nữa', async () => {
        const { read, put, stored, dialog, toasts } = await ask();
        const now = { logoUrl: 'https://cdn/logo.png', brandColor: '#12a594', holdMinutes: 15 };
        await read(now);
        const r = put();
        expect([dialog()[0], r.request.body]).toEqual(['', { ...now, maxSeatsPerHold: 6, onlineSalesEnabled: false }]);
        await stored(r, { ...now, maxSeatsPerHold: 6, onlineSalesEnabled: false });
        expect(toasts()).toEqual([['success', 'Đã lưu cài đặt']]);
      });

      it('tab khác đã đăng nhập rạp khác trong lúc hộp mở: không tắt bán của rạp đó', async () => {
        const { one, after, session, ctrl, alert, calls } = await ask();
        const r = one('GET', SETTINGS_URL);
        await switchTenant(session, ctrl);
        await after((x) => x.flush(rapSettings()), r);
        expect([alert(), calls()]).toEqual(['Trình duyệt này vừa đăng nhập rạp khác nên chưa lưu. Bạn tải lại trang nhé.', []]);
      });

      it('không đọc được bản mới: chưa gửi gì', async () => {
        const { one, after, alert, calls, isOn } = await ask();
        await after(lose, one('GET', SETTINGS_URL));
        expect([alert(), calls(), isOn()]).toEqual([LATER, [], false]);
      });
    });

    it('bật lại thì không hỏi', async () => {
      const { boot, flip, isOn, press, read, put, dialog } = await setup();
      await boot({ onlineSalesEnabled: false });
      expect(isOn()).toBe(false);
      await flip();
      await press(SAVE);
      await read({ onlineSalesEnabled: false });
      expect([dialog()[0], put().request.body.onlineSalesEnabled]).toEqual(['', true]);
    });

    it('định tắt mà tab khác đã tắt rồi: không hỏi, không gửi lại', async () => {
      const { boot, flip, press, read, calls, toasts, isOn, button } = await setup();
      await boot();
      await flip();
      await press(SAVE);
      await read({ onlineSalesEnabled: false });
      expect(calls()).toEqual([`GET ${TENANT_URL}`]);
      expect([toasts(), isOn(), button(SAVE)!.disabled]).toEqual([[['success', 'Đã lưu cài đặt']], false, true]);
    });
  });

  describe('số ghế', () => {
    it.each(['0', '11', '', 'tám', '8.5', '100'])('%j: báo lỗi ở đúng ô, không gửi', async (value) => {
      const { boot, seats, type, error, press, calls } = await setup();
      await boot();
      await type(seats(), value, false);
      // đang gõ dở thì chưa nhắc
      expect(error(seats())).toBe('');
      await press(SAVE);
      expect([error(seats()), calls(), document.activeElement === seats()]).toEqual([SEATS_RULE, [], true]);
    });

    it('rời ô là nhắc ngay', async () => {
      const { boot, seats, type, error } = await setup();
      await boot();
      await type(seats(), '11');
      expect(error(seats())).toBe(SEATS_RULE);
    });
  });

  describe('lưu', () => {
    it('chưa đổi gì hoặc đổi rồi trả lại thì khóa nút', async () => {
      const { boot, button, seats, hex, type, pickHold } = await setup();
      await boot();
      const locked = () => button(SAVE)!.disabled;
      expect(locked()).toBe(true);
      await type(seats(), '6');
      await pickHold(15);
      await type(hex(), 'f2542d');
      expect(locked()).toBe(false);
      await type(seats(), '8');
      await pickHold(10);
      await type(hex(), '2F80ED');
      expect(locked()).toBe(true);
    });

    it('lưu xong thì logo, màu ở thanh bên đổi; trước đó thì chưa', async () => {
      const { boot, hex, type, pickFile, after, one, press, read, put, logos, toasts, button } = await setup();
      await boot();
      await pickFile(image('logo.png'));
      await after((r) => r.flush({ id: 'moi', url: media('moi') }), one('POST', MEDIA_URL));
      await type(hex(), 'f2542d');
      await press(SAVE);
      await read();
      const r = put();
      expect([r.request.body, logos(), frameInk()]).toEqual([
        { logoUrl: media('moi'), brandColor: '#f2542d', holdMinutes: 10, maxSeatsPerHold: 8 }, [media('moi'), media('moi'), null], ink('#2f80ed'),
      ]);
      await after((x) => x.flush(rapSettings({ logoUrl: media('moi'), brandColor: '#f2542d' })), r);
      await after((x) => x.flush({ ...TENANT, logoUrl: media('moi'), brandColor: '#f2542d' }), one('GET', TENANT_URL));
      expect([logos(), frameInk()]).toEqual([Array(3).fill(media('moi')), ink('#f2542d')]);
      expect([toasts(), button(SAVE)!.disabled]).toEqual([[['success', 'Đã lưu cài đặt']], true]);
      // nút vừa bấm đã khóa thì focus không rơi về đầu trang
      expect(document.activeElement).not.toBe(document.body);
    });

    it('khung tải lại rạp lỗi thì vẫn là đã lưu', async () => {
      const { boot, hex, type, press, read, put, after, one, toasts, alert, button } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      await read();
      await after((r) => r.flush(rapSettings({ brandColor: '#f2542d' })), put());
      await after(lose, one('GET', TENANT_URL));
      expect([toasts(), alert(), button(SAVE)!.disabled, hex().value]).toEqual([[['success', 'Đã lưu cài đặt']], '', true, 'f2542d']);
    });

    it('trang mở từ lâu: ô không đụng tới theo bản mới của server, không ghi đè bản cũ', async () => {
      const { boot, hex, type, press, read, put, stored, seats, hold } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      const now = { logoUrl: media('ho'), holdMinutes: 7, maxSeatsPerHold: 4 };
      await read(now);
      const r = put();
      expect(r.request.body).toEqual({ ...now, brandColor: '#f2542d' });
      await stored(r, { ...now, brandColor: '#f2542d' });
      expect([seats().value, hold().value]).toEqual(['4', '7']);
    });

    it('tab khác đã đăng nhập rạp khác: không ghi cài đặt sang rạp đó', async () => {
      const { boot, hex, type, press, one, after, session, calls, alert, ctrl } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      const r = one('GET', SETTINGS_URL);
      await switchTenant(session, ctrl);
      await after((x) => x.flush(rapSettings({ brandColor: '#12a594' })), r);
      expect([alert(), calls()]).toEqual(['Trình duyệt này vừa đăng nhập rạp khác nên chưa lưu. Bạn tải lại trang nhé.', []]);
    });

    it('phiên đổi sang rạp khác trong lúc đang gửi: kết quả là của rạp cũ, không báo, không áp màu cho rạp kia', async () => {
      const { boot, hex, type, press, read, put, after, session, calls, alert, toasts, ctrl } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      await read();
      const r = put();
      await switchTenant(session, ctrl);
      const before = frameInk();
      await after((x) => x.flush(rapSettings({ brandColor: '#f2542d' })), r);
      expect([alert(), toasts(), calls(), frameInk()]).toEqual(['', [], [], before]);
    });

    it('bấm đúp chỉ gửi một lần; đang lưu thì khóa mọi ô', async () => {
      const { boot, hex, type, button, settle, read, put, calls, $$, seats, hold, online, swatches, picker, stored } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      button(SAVE)!.click();
      button(SAVE)!.click();
      await settle();
      await read();
      const r = put();
      expect([calls(), button(SAVE)!.getAttribute('aria-busy')]).toEqual([[], 'true']);
      const locked = () => [hex().readOnly, seats().readOnly, hold().disabled, online().disabled, picker().disabled, button('Tải logo')!.disabled, ...swatches().map((s) => s.disabled)];
      expect(locked()).toEqual(locked().map(() => true));
      await stored(r, { brandColor: '#f2542d' });
      expect(locked()).toEqual(locked().map(() => false));
      expect($$('.st-failure')).toEqual([]);
    });

    it('phím Enter trong ô cũng là lưu', async () => {
      const { boot, seats, type, $, settle, read, put } = await setup();
      await boot();
      await type(seats(), '6', false);
      const save = $<HTMLButtonElement>('button[type="submit"]')!;
      expect(save.getAttribute('form')).toBe($('form')!.id);
      $('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      await settle();
      await read();
      expect(put().request.body.maxSeatsPerHold).toBe(6);
    });
  });

  describe('logo', () => {
    it.each([
      ['SVG', image('a.svg', 'image/svg+xml'), undefined, 'Chỉ nhận ảnh JPG, PNG hoặc WebP.'],
      ['nhỏ quá', image('a.png'), async () => ({ w: 200, h: 256 }), 'Ảnh này 200 × 256 px, cần tối thiểu 256 × 256 px.'],
      ['ảnh hỏng', image('a.png'), async () => Promise.reject(new Error('x')), 'Không đọc được ảnh này. Bạn chọn ảnh khác nhé.'],
    ] as [string, File, ImageSize | undefined, string][])('%s: báo ngay, không tải lên', async (_, file, size, want) => {
      const { boot, pickFile, calls, logoError, logos, button } = await setup(size);
      await boot({ logoUrl: media('cu') });
      await pickFile(file);
      expect([logoError(), calls(), logos().slice(0, 2), button(SAVE)!.disabled]).toEqual([want, [], [media('cu'), media('cu')], true]);
    });

    it('chọn là tải lên ngay; đang tải thì khóa lưu và hỏi khi rời trang', async () => {
      const { boot, pickFile, one, after, seats, type, button, $, settle, calls, logos } = await setup();
      await boot();
      await type(seats(), '6');
      await pickFile(image('logo.png'));
      const up = one('POST', MEDIA_URL);
      expect((up.request.body.get('file') as File).name).toBe('logo.png');
      expect([button(SAVE)!.disabled, text($('.st-logo-row + [role="status"]'))]).toEqual([true, 'Đang tải ảnh lên…']);
      $('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      await settle();
      expect(calls()).toEqual([]);
      await after((r) => r.flush({ id: 'moi', url: media('moi') }), up);
      expect([button(SAVE)!.disabled, logos()]).toEqual([false, [media('moi'), media('moi'), null]]);
    });

    it('Xóa rồi lưu thì về chữ viết tắt', async () => {
      const { boot, press, logos, $, read, put, stored, button } = await setup();
      await boot({ logoUrl: media('cu') });
      await press('Xóa');
      expect([logos().slice(0, 2), text($('.st-logo')), button('Xóa'), document.activeElement === button('Tải logo')]).toEqual([[null, null], 'MX', undefined, true]);
      await press(SAVE);
      await read({ logoUrl: media('cu') });
      const r = put();
      expect(r.request.body.logoUrl).toBeNull();
      await stored(r, {});
      expect(text($('.ad-logo .cb-logo__mark'))).toBe('MX');
    });

    it('xóa hoặc rời trang lúc đang tải thì bỏ ảnh đang tải', async () => {
      const { boot, pickFile, one, press, logos, $, leave, dialog, router, button } = await setup();
      await boot();
      await pickFile(image('a.png'));
      const a = one('POST', MEDIA_URL);
      await press('Xóa');
      expect([a.cancelled, logos()[0], text($('.st-logo-row + [role="status"]')), button(SAVE)!.disabled]).toEqual([true, null, '', true]);
      await pickFile(image('b.png'));
      const b = one('POST', MEDIA_URL);
      await leave();
      expect([dialog()[0], b.cancelled]).toEqual(['Bạn có thay đổi chưa lưu', false]);
      await press('Rời trang');
      expect([router.url, b.cancelled]).toEqual(['/phim', true]);
    });

    it('tải lên lỗi: báo, giữ logo cũ, chọn lại đúng file đó vẫn chạy', async () => {
      const { boot, pickFile, one, after, logoError, logos, $ } = await setup();
      await boot({ logoUrl: media('cu') });
      const cleared = vi.fn();
      Object.defineProperty($('input[type="file"]')!, 'value', { configurable: true, get: () => 'x', set: cleared });
      const same = image('a.png');
      const fail = async (act: (r: TestRequest) => void) => {
        await pickFile(same);
        await after(act, one('POST', MEDIA_URL));
        return logoError();
      };
      expect([await fail(lose), logos()[0]]).toEqual(['Mất kết nối mạng nên chưa tải được ảnh. Bạn chọn lại ảnh nhé.', media('cu')]);
      expect(await fail(refuse(500, 'HTTP_500'))).toBe('Máy chủ đang lỗi nên chưa tải được ảnh. Bạn chọn lại ảnh nhé.');
      expect(await fail(refuse(400, 'VALIDATION_FAILED', 'Ảnh tối đa 2 MB', { fields: { file: 'Ảnh tối đa 2 MB' } }))).toBe('Ảnh tối đa 2 MB');
      expect(cleared.mock.calls).toEqual([[''], [''], ['']]);
      expect([await fail((r) => r.flush({ id: 'moi', url: media('moi') })), logos()[0]]).toEqual(['', media('moi')]);
    });
  });

  describe('lưu không trọn vẹn', () => {
    /** Đổi màu và số ghế, bấm lưu, rồi lần gửi gặp `act`. */
    async function losing(act: (r: TestRequest) => void) {
      const t = await setup();
      await t.boot();
      await t.type(t.hex(), 'f2542d');
      await t.type(t.seats(), '6');
      await t.press(SAVE);
      await t.read();
      await t.after(act, t.put());
      return t;
    }
    const MINE = { brandColor: '#f2542d', maxSeatsPerHold: 6 };

    it('502 SYNC_FAILED: chắc chắn chưa lưu, giữ bản sửa, không đọc lại', async () => {
      const { alert, calls, hex, seats, button, toasts, press, read, put } = await losing(refuse(502, 'SYNC_FAILED', 'Không đồng bộ được với dịch vụ khác'));
      expect(alert()).toBe('Chưa lưu được, cài đặt vẫn giữ nguyên. Hệ thống đặt vé chưa nhận, bạn thử lại sau nhé.');
      expect([calls(), hex().value, seats().value, button(SAVE)!.disabled, toasts()]).toEqual([[], 'f2542d', '6', false, []]);
      expect([document.activeElement === button(SAVE), frameInk()]).toEqual([true, ink('#2f80ed')]);
      await press(SAVE);
      expect(alert()).toBe('');
      await read();
      expect(put().request.body).toMatchObject(MINE);
    });

    it.each([['mất mạng', lose], ['502', refuse(502, 'HTTP_502')]])('%s mà server đã ghi: coi là đã lưu', async (_, act) => {
      const { read, one, after, toasts, alert, button, isOn } = await losing(act);
      await read({ ...MINE, onlineSalesEnabled: false });
      await after((r) => r.flush({ ...TENANT, brandColor: '#f2542d' }), one('GET', TENANT_URL));
      expect([toasts(), alert(), button(SAVE)!.disabled, isOn(), frameInk()]).toEqual([[['success', 'Đã lưu cài đặt']], '', true, false, ink('#f2542d')]);
    });

    it.each([['mất mạng', lose, 'Mất kết nối mạng'], ['502', refuse(502, 'HTTP_502'), 'Máy chủ đang lỗi']])('%s mà server chưa ghi: giữ bản sửa, lưu lại được', async (_, act, why) => {
      const { read, toasts, alert, hex, seats, press, put } = await losing(act);
      // một trường khớp là chưa đủ
      await read({ brandColor: '#f2542d' });
      expect([toasts(), alert(), hex().value, seats().value]).toEqual([[], `${why} nên chưa lưu được. Bạn bấm lưu lại nhé.`, 'f2542d', '6']);
      await press(SAVE);
      await read({ brandColor: '#f2542d' });
      expect(put().request.body).toMatchObject(MINE);
    });

    it('đọc lại cũng lỗi: chưa rõ; lần sau đọc thấy đã đúng thì thôi gửi', async () => {
      const { after, one, alert, button, toasts, press, read, calls } = await losing(lose);
      await after(lose, one('GET', SETTINGS_URL));
      expect([alert(), toasts(), document.activeElement === button(SAVE)]).toEqual([UNKNOWN, [], true]);
      await press(SAVE);
      await read(MINE);
      expect([calls(), toasts(), alert(), button(SAVE)!.disabled]).toEqual([[`GET ${TENANT_URL}`], [['success', 'Đã lưu cài đặt']], '', true]);
    });

    it('chưa rõ kết quả thì trả lại như cũ vẫn là chưa lưu', async () => {
      const { after, one, type, hex, seats, button, leave, dialog, press, read, put } = await losing(lose);
      await after(lose, one('GET', SETTINGS_URL));
      await type(hex(), '2f80ed');
      await type(seats(), '8');
      expect(button(SAVE)!.disabled).toBe(false);
      await leave();
      expect(dialog()[0]).toBe('Bạn có thay đổi chưa lưu');
      await press('Ở lại');
      await press(SAVE);
      // server đã ghi lần trước: phải gửi bản cũ lên để trả lại
      await read(MINE);
      expect(put().request.body).toMatchObject({ brandColor: '#2f80ed', maxSeatsPerHold: 8 });
    });

    it('tắt bán online mà chưa rõ kết quả, gạt bật lại: phải gửi cờ bật', async () => {
      const { boot, flip, press, read, put, after, one, dialog } = await setup();
      await boot();
      await flip();
      await press(SAVE);
      await read();
      await press('Tạm ngưng');
      await read();
      await after(lose, put());
      await after(lose, one('GET', SETTINGS_URL));
      await flip();
      await press(SAVE);
      await read({ onlineSalesEnabled: false });
      expect([dialog()[0], put().request.body.onlineSalesEnabled]).toEqual(['', true]);
    });

    it('chưa rõ kết quả lần đổi màu, trong lúc đó tab khác tắt bán online: lưu lại vẫn không bật', async () => {
      const { after, one, press, read, put, stored, isOn } = await losing(lose);
      await after(lose, one('GET', SETTINGS_URL));
      await press(SAVE);
      await read({ onlineSalesEnabled: false });
      const r = put();
      expect(r.request.body).toEqual({ logoUrl: null, holdMinutes: 10, ...MINE });
      await stored(r, { ...MINE, onlineSalesEnabled: false });
      expect(isOn()).toBe(false);
    });

    it('không đọc được bản mới trước khi gửi: chưa gửi gì', async () => {
      const { boot, hex, type, press, after, one, alert, calls, button } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      await after(lose, one('GET', SETTINGS_URL));
      expect([alert(), calls(), button(SAVE)!.disabled]).toEqual([LATER, [], false]);
    });

    it('trả ô về như cũ thì hết báo lỗi', async () => {
      const { type, hex, seats, alert } = await losing(refuse(502, 'SYNC_FAILED'));
      expect(alert()).not.toBe('');
      await type(hex(), '2f80ed');
      await type(seats(), '8');
      expect(alert()).toBe('');
    });

    it('server chê: nói rõ ô nào; lý do khác thì theo câu của server', async () => {
      const a = await losing(refuse(400, 'VALIDATION_FAILED', 'Cài đặt chưa hợp lệ', { fields: { holdMinutes: 'từ 5 đến 20 phút', maxSeatsPerHold: 'từ 1 đến 10 ghế' } }));
      expect([a.alert(), a.calls()]).toEqual(['Thời gian giữ ghế từ 5 đến 20 phút. Số ghế tối đa mỗi lượt từ 1 đến 10 ghế.', []]);
      TestBed.resetTestingModule();
      const b = await losing(refuse(403, 'FORBIDDEN', 'Bạn không có quyền làm việc này'));
      expect(b.alert()).toBe('Bạn không có quyền làm việc này');
    });

    it('hết phiên: đã có hộp thoại riêng, chỉ giữ bản sửa', async () => {
      const { alert, toasts, hex, calls, button } = await losing(refuse(401, 'SESSION_EXPIRED'));
      expect([alert(), toasts(), hex().value, calls(), button(SAVE)!.disabled]).toEqual(['', [], 'f2542d', [], false]);
    });
  });

  describe('rời trang', () => {
    it('còn thay đổi thì hỏi; bỏ thay đổi thì màu khung không đổi', async () => {
      const { boot, hex, type, leave, dialog, press, router } = await setup();
      await boot();
      const before = html.getAttribute('style');
      await type(hex(), 'f2542d');
      await leave();
      expect(dialog()).toEqual(['Bạn có thay đổi chưa lưu', 'Rời trang này thì mất các thay đổi vừa làm.']);
      await press('Ở lại');
      expect([router.url, hex().value]).toEqual(['/cai-dat', 'f2542d']);
      await leave();
      await press('Rời trang');
      expect([router.url, html.getAttribute('style'), html.getAttribute('data-theme')]).toEqual(['/phim', before, 'light']);
    });

    it('trả lại như cũ thì đi luôn, không hỏi', async () => {
      const { boot, hex, type, flip, leave, dialog, router } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await flip();
      await type(hex(), '2F80ED');
      await flip();
      await leave();
      expect([dialog()[0], router.url]).toEqual(['', '/phim']);
    });

    it('đăng xuất lúc đang xem trước: không để lại màu xem trước', async () => {
      const { boot, hex, type, session, leave, settle } = await setup();
      await boot();
      const before = html.getAttribute('style');
      await type(hex(), 'f2542d');
      void session.logout();
      await leave('/dang-nhap');
      await settle();
      expect([html.getAttribute('style'), document.querySelector('app-settings-page')]).toEqual([before, null]);
    });

    it('rời trang lúc đang gửi: vẫn báo kết quả, khung vẫn theo màu mới', async () => {
      const { boot, hex, type, press, read, put, leave, stored, toasts, router } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      await read();
      const r = put();
      await leave();
      await press('Rời trang');
      expect([router.url, r.cancelled]).toEqual(['/phim', false]);
      await stored(r, { brandColor: '#f2542d' }, { brandColor: '#f2542d' });
      expect([toasts(), frameInk()]).toEqual([[['success', 'Đã lưu cài đặt']], ink('#f2542d')]);
    });

    it('rời trang lúc đang gửi mà lưu lỗi: báo bằng thông báo nhanh', async () => {
      const { boot, hex, type, press, read, put, leave, after, toasts } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      await read();
      const r = put();
      await leave();
      await press('Rời trang');
      await after(lose, r);
      await read();
      expect(toasts()).toEqual([['danger', 'Cài đặt rạp: Mất kết nối mạng nên chưa lưu được.']]);
    });

    it('chọn rời trang lúc còn đang đọc bản mới: không gửi nữa', async () => {
      const { boot, hex, type, press, one, leave, after, calls, router, toasts } = await setup();
      await boot();
      await type(hex(), 'f2542d');
      await press(SAVE);
      const r = one('GET', SETTINGS_URL);
      await leave();
      await press('Rời trang');
      await after((x) => x.flush(rapSettings()), r);
      expect([router.url, calls(), toasts()]).toEqual(['/phim', [], []]);
    });

    it('đang hỏi rời trang thì chưa gửi; Ở lại rồi bấm lưu tiếp được', async () => {
      const { boot, flip, press, one, leave, after, calls, $$, dialog } = await setup();
      await boot();
      await flip();
      await press(SAVE);
      const r = one('GET', SETTINGS_URL);
      await leave();
      await after((x) => x.flush(rapSettings()), r);
      expect([calls(), $$('.cb-dialog').length, dialog()[0]]).toEqual([[], 1, 'Bạn có thay đổi chưa lưu']);
      await press('Ở lại');
      await press(SAVE);
      one('GET', SETTINGS_URL);
    });
  });
});

describe('quyền vào /cai-dat', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => html.removeAttribute('style'));

  async function open(roles: StaffRole[], allowed: boolean) {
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
    const nav = harness.navigateByUrl('/cai-dat');
    await flushStart(ctrl, roles);
    if (allowed) await flushRap(ctrl);
    await nav;
    return { ctrl, router: TestBed.inject(Router), text: text(harness.fixture.nativeElement) };
  }

  it.each<StaffRole>(['CINEMA_MANAGER', 'CASHIER', 'TICKET_CHECKER'])('%s: không có quyền, không hỏi cài đặt', async (role) => {
    const s = await open([role], false);
    expect(s.text).toContain('Bạn không có quyền xem trang này');
    expect(s.ctrl.match(SETTINGS_URL)).toEqual([]);
  });

  it('chủ rạp vào được; route thật có hỏi khi rời trang', async () => {
    const s = await open(['TENANT_OWNER'], true);
    expect([s.router.url, s.ctrl.match(SETTINGS_URL).length]).toEqual(['/cai-dat', 1]);
    expect(routes.flatMap((r) => r.children ?? []).find((r) => r.path === 'cai-dat')!.canDeactivate).toEqual([unsavedGuard]);
  });
});
