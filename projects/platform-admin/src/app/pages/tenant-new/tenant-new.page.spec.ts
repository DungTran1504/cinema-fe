import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, CreatedTenant, PlatformOverview, PlatformTenant, ServerClock, staffAuthInterceptor } from '@cinema/api-client';
import { IMAGE_SIZE, SessionStore } from '@cinema/staff';
import { AUTH, REFUSED, settle as tick, tokens } from '@cinema/staff/testing';
import { ToastService } from '@cinema/ui';
import { routes } from '../../app.routes';
import { overview, OVERVIEW_URL, owner, PLATFORM_USER, tenant, tenantDetail } from '../../core/platform.fixture';

const TENANTS = '/api/v1/core/platform/tenants';
const MINE = `${TENANTS}/t9`;
const SECRET = 'Kx7mPq2RtW';
const FORM = 'Chỉ dùng chữ thường không dấu, số và dấu gạch ngang, 3–32 ký tự';
const TAKEN = '“sen-hong” đã có rạp dùng.';
const UNKNOWN = 'Chưa rõ đã tạo chưa. Bạn xem lại Danh sách rạp trước khi bấm lần nữa.';
const LATER = 'Mất kết nối mạng nên chưa tạo được. Bạn bấm lại nhé.';
const LOGO_LOST = 'Đã tạo rạp nhưng chưa tải được logo. Chủ rạp tải lại ở Cài đặt rạp nhé.';
const UNSEEN = 'Đã tạo Rạp Sen Hồng nhưng chưa ai thấy mật khẩu tạm của chủ rạp.';
const EMAIL = 'chu-rap@sen-hong.example.com';
const FILLED = { 'Tên rạp': 'Rạp Sen Hồng', 'Tên chủ rạp': 'Trần Sen', 'Email chủ rạp': EMAIL, 'Tên miền con': 'sen-hong' };

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = `HTTP_${status}`, message = 'x', details = {}) => (r: TestRequest) => r.flush({ code, message, details }, { status, statusText: 'x' });
const list = (...tenants: PlatformTenant[]) => (r: TestRequest) => r.flush(overview({ tenants: [tenant(), ...tenants] }));
const image = (name = 'logo.png', type = 'image/png') => new File(['x'], name, { type });

/** Rạp do chính lần bấm này tạo; gọi lúc cần để giờ tạo không trước lúc bấm. */
const mine = (over: Partial<PlatformTenant> = {}) =>
  tenant({ id: 't9', name: 'Rạp Sen Hồng', slug: 'sen-hong', brandColor: '#e5484d', cinemaCount: 0, ticketsThisMonth: 0, createdAt: new Date().toISOString(), ...over });
const created = (): CreatedTenant => ({ ...mine(), owner: { ...owner(), tempPassword: SECRET } });
const detail = (email = EMAIL) => (r: TestRequest) => r.flush(tenantDetail({ tenant: mine(), owners: [owner({ email })] }));

interface Options {
  /** null: chưa trả lời. */
  data?: PlatformOverview | null;
  size?: { w: number; h: number };
}

/** Trang nằm trong khung thật, để có số liệu chung và hộp hỏi khi rời trang. */
async function setup({ data = overview(), size = { w: 512, h: 512 } }: Options = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes, withComponentInputBinding()),
      provideLocationMocks(),
      provideHttpClient(withInterceptors([staffAuthInterceptor])),
      provideHttpClientTesting(),
      { provide: AUTH_SESSION, useExisting: SessionStore },
      { provide: IMAGE_SIZE, useValue: async () => size },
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
  await harness.navigateByUrl('/rap/moi');

  const root = harness.fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  /** Không dùng whenStable(): đang hỏi lúc rời trang thì lần chuyển trang còn treo. */
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      await tick();
      harness.detectChanges();
    }
  };
  const one = (method: string, url: string) => {
    const all = ctrl.match((r) => r.method === method && r.url === url);
    expect(all.map((r) => `${r.request.method} ${r.request.url}`)).toEqual([`${method} ${url}`]);
    return all[0];
  };
  /** Trả lời đúng một lời gọi đang chờ. */
  const answer = async (method: string, url: string, act: (r: TestRequest) => void) => {
    act(one(method, url));
    await settle();
  };
  const post = (act: (r: TestRequest) => void) => answer('POST', TENANTS, act);
  const ask = (act: (r: TestRequest) => void) => answer('GET', OVERVIEW_URL, act);
  /** Các lời gọi đang chờ. */
  const calls = () => ctrl.match(() => true).filter((r) => !r.cancelled).map((r) => `${r.request.method} ${r.request.url}`);
  /** Tab khác đăng nhập người khác: tab này đổi theo ngay tại trang đang mở. */
  /** Cứ 15 phút phiên đổi token một lần: user là object mới, vẫn là người đó. */
  const renewSession = async () => {
    const renewed = session.refresh();
    await settle();
    one('POST', `${AUTH}/refresh`).flush(tokens(6, { ...PLATFORM_USER }));
    await renewed;
    await settle();
  };
  const switchUser = async () => {
    const login = session.login('b@b.c', 'mat-khau', true);
    one('POST', `${AUTH}/login`).flush(tokens(5, { ...PLATFORM_USER, id: 'p2' }));
    await login;
    await settle();
  };
  await settle();
  if (data) await ask((r) => r.flush(data));

  const field = (label: string) => $$('main .cb-field').find((f) => text(f.querySelector('label')).replace('*', '') === label)!;
  const box = (label: string) => field(label).querySelector('input')!;
  const type = async (label: string, value: string) => {
    const el = box(label);
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input'));
    await settle();
  };
  const leave = async (label: string) => {
    box(label).blur();
    box(label).dispatchEvent(new Event('blur'));
    await settle();
  };
  /** Chữ báo sai của ô; ô không sai thì trống. */
  const wrong = (label: string) => (field(label).classList.contains('cb-field--error') ? text(field(label).querySelector('.cb-field__hint')) : '');
  const errors = () => Object.keys(FILLED).map(wrong);
  const fill = async (over: Partial<typeof FILLED> = {}) => {
    for (const [label, value] of Object.entries({ ...FILLED, ...over })) await type(label, value);
  };
  const button = (label: string) => $$<HTMLButtonElement>('button').find((b) => text(b) === label);
  const press = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled]).toEqual([label, false]);
    b!.focus();
    b!.click();
    await settle();
  };
  const alert = () => text($('main .ad-banner[role="alert"] span'));
  const dialog = () => text($('.cb-dialog__title'));
  const free = () => text($('#tn-free'));
  const pick = async (file: File) => {
    const input = $<HTMLInputElement>('main input[type="file"]')!;
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    await settle();
  };
  /** Mở một trang khác trong khung mà không chờ xong. */
  const go = async (url: string) => {
    void router.navigateByUrl(url);
    await settle();
  };
  const said = () => toasts.toasts().map((t) => t.message);
  /** Mật khẩu còn nằm đâu đó trong trang, địa chỉ, storage hay thông báo không. */
  const leaked = () =>
    [document.documentElement.outerHTML, ...[...document.querySelectorAll('input')].map((i) => i.value), TestBed.inject(Location).path(), JSON.stringify([history.state, { ...localStorage }, { ...sessionStorage }, toasts.toasts()])].some((s) => s.includes(SECRET));
  return { root, ctrl, router, session, toasts, $, $$, settle, one, answer, post, ask, calls, switchUser, renewSession, field, box, type, leave, wrong, errors, fill, button, press, alert, dialog, free, pick, go, said, leaked };
}

type Page = Awaited<ReturnType<typeof setup>>;

describe('TenantNewPage', () => {
  // Nạp sẵn mã của trang chi tiết, để chuyển sang đó không phải chờ tải.
  beforeAll(() => import('../tenant/tenant.page'));
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    URL.createObjectURL = vi.fn(() => 'blob:logo');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    Reflect.deleteProperty(URL, 'createObjectURL');
    Reflect.deleteProperty(URL, 'revokeObjectURL');
    Reflect.deleteProperty(navigator, 'onLine');
  });

  describe('màn', () => {
    it('đủ ô, ba bước ở cột phải, không còn lời hứa gửi email', async () => {
      const { $, $$, box, field } = await setup();
      expect(text($('h1'))).toBe('Tạo rạp mới');
      expect($$('main .cb-field label').map(text)).toEqual(['Tên rạp*', 'Tên chủ rạp*', 'Email chủ rạp*', 'Tên miền con*']);
      expect(text(field('Tên miền con').querySelector('.cb-field__hint'))).toBe('Khách vào trang bán vé bằng địa chỉ này');
      expect([box('Tên rạp').maxLength, box('Tên chủ rạp').maxLength, box('Email chủ rạp').type]).toEqual([80, 80, 'email']);
      expect($$('.ad-steps li').map(text)).toEqual([
        'Tạo tài khoản chủ rạpMật khẩu tạm hiện một lần, hiệu lực 48 giờ',
        'Tạo merchant thanh toán thử nghiệmMã merchant và khóa bí mật riêng cho rạp',
        'Bật trang bán véHiện “Rạp chưa mở bán suất nào” cho đến khi rạp mở bán',
      ]);
      expect(text($('aside.ad-card .ad-banner'))).toBe('Tên miền con không đổi được sau khi tạo.');
      expect(text($('main'))).not.toContain('email mời');
      expect($$<HTMLAnchorElement>('main a').map((a) => [text(a), a.getAttribute('href')])).toEqual([['Rạp', '/rap'], ['Hủy', '/rap']]);
    });

    it('màu: chọn sẵn ô đầu, nút mẫu đổi theo, phím mũi tên chọn ô kế', async () => {
      const { $, $$, settle } = await setup();
      const swatches = () => $$<HTMLButtonElement>('[role="radio"]');
      const on = () => swatches().filter((s) => s.getAttribute('aria-checked') === 'true').map((s) => s.getAttribute('aria-label'));
      expect(swatches().map((s) => s.getAttribute('aria-label'))).toEqual(['Đỏ hồng', 'Xanh dương', 'Cam đỏ', 'Xanh ngọc', 'Tím', 'Vàng chanh']);
      expect([on(), text($('.tn-sample'))]).toEqual([['Đỏ hồng'], 'Tiếp tụcNút trên trang bán vé (nền tối) · 4,5 : 1']);
      expect(swatches().map((s) => s.tabIndex)).toEqual([0, -1, -1, -1, -1, -1]);
      swatches()[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' }));
      await settle();
      expect([on(), document.activeElement?.getAttribute('aria-label')]).toEqual([['Vàng chanh'], 'Vàng chanh']);
      expect(text($('.tn-sample'))).not.toContain('4,5 : 1');
    });
  });

  describe('tên miền con', () => {
    it('chữ hoa thành chữ thường, bỏ khoảng trắng, con trỏ ở yên chỗ đang gõ', async () => {
      const { box, settle } = await setup();
      const el = box('Tên miền con');
      el.focus();
      el.value = 'Sen Hong';
      el.setSelectionRange(5, 5);
      el.dispatchEvent(new Event('input'));
      await settle();
      expect([el.value, el.selectionStart]).toEqual(['senhong', 4]);
    });

    it('bộ gõ đang ghép chữ thì không viết đè, ghép xong mới sửa', async () => {
      const { box, settle } = await setup();
      const el = box('Tên miền con');
      el.value = 'Sen';
      el.dispatchEvent(new InputEvent('input', { isComposing: true }));
      await settle();
      expect(el.value).toBe('Sen');
      el.dispatchEvent(new CompositionEvent('compositionend'));
      await settle();
      expect(el.value).toBe('sen');
    });

    it('gõ dở thì chưa báo sai, rời ô mới báo, gõ lại là hết', async () => {
      const { type, leave, wrong } = await setup();
      for (const [value, want] of [['se', FORM], ['admin', '“admin” là tên dành riêng của hệ thống. Chọn tên khác.'], ['may-xanh', '“may-xanh” đã có rạp dùng.']]) {
        await type('Tên miền con', value);
        expect([value, wrong('Tên miền con')]).toEqual([value, '']);
        await leave('Tên miền con');
        expect([value, wrong('Tên miền con')]).toEqual([value, want]);
      }
      await type('Tên miền con', 'may-xanh-2');
      expect(wrong('Tên miền con')).toBe('');
    });

    it('chữ có dấu, dấu lạ thì báo ngay vì gõ tiếp cũng sai', async () => {
      const { type, wrong } = await setup();
      await type('Tên miền con', 'rạp-sen');
      expect(wrong('Tên miền con')).toBe(FORM);
    });

    it('bỏ trống rồi rời ô thì chưa nhắc', async () => {
      const { leave, errors } = await setup();
      for (const label of Object.keys(FILLED)) await leave(label);
      expect(errors()).toEqual(['', '', '', '']);
    });

    it('vừa hỏi danh sách xong mới nói Còn trống; sai thì không có dòng này', async () => {
      const { type, free, box } = await setup();
      expect(free()).toBe('');
      await type('Tên miền con', 'sen-hong');
      expect(free()).toBe('Còn trống · trang bán vé sẽ ở sen-hong');
      expect(box('Tên miền con').getAttribute('aria-describedby')).toContain('tn-free');
      await type('Tên miền con', 'may-xanh');
      expect(free()).toBe('');
    });

    it('chưa tải được danh sách thì không nói Còn trống', async () => {
      const { type, free, ask } = await setup({ data: null });
      await type('Tên miền con', 'sen-hong');
      expect(free()).toBe('Trang bán vé sẽ ở sen-hong');
      await ask(list());
      expect(free()).toBe('Còn trống · trang bán vé sẽ ở sen-hong');
    });

    it('danh sách đã cũ thì không nói Còn trống, nhưng tên đã có trong đó vẫn báo trùng', async () => {
      const { type, leave, free, wrong, ask, settle } = await setup();
      window.dispatchEvent(new Event('online'));
      await settle();
      await ask(refuse(500));
      await type('Tên miền con', 'sen-hong');
      expect(free()).toBe('Trang bán vé sẽ ở sen-hong');
      await type('Tên miền con', 'may-xanh');
      await leave('Tên miền con');
      expect(wrong('Tên miền con')).toBe('“may-xanh” đã có rạp dùng.');
    });
  });

  describe('bấm Tạo rạp', () => {
    it('thiếu ô thì báo từng ô, focus ô đầu, không gửi; sửa ô nào hết lỗi ô đó', async () => {
      const { press, errors, box, type, calls } = await setup();
      await press('Tạo rạp');
      expect(errors()).toEqual(['Nhập tên rạp', 'Nhập tên chủ rạp', 'Nhập email chủ rạp', 'Nhập tên miền con']);
      expect(document.activeElement).toBe(box('Tên rạp'));
      expect(box('Tên rạp').getAttribute('aria-invalid')).toBe('true');
      expect(calls()).toEqual([]);
      await type('Tên rạp', 'Rạp Sen Hồng');
      expect(errors()).toEqual(['', 'Nhập tên chủ rạp', 'Nhập email chủ rạp', 'Nhập tên miền con']);
      await press('Tạo rạp');
      expect(document.activeElement).toBe(box('Tên chủ rạp'));
    });

    it('toàn dấu cách, email sai dạng, tên miền con sai thì không gửi', async () => {
      const { fill, press, errors, calls, box } = await setup();
      await fill({ 'Tên rạp': '   ', 'Email chủ rạp': 'chu-rap', 'Tên miền con': 'ab' });
      await press('Tạo rạp');
      expect(errors()).toEqual(['Nhập tên rạp', '', 'Email chưa đúng dạng, ví dụ ten@email.com', FORM]);
      expect([document.activeElement, calls()]).toEqual([box('Tên rạp'), []]);
    });

    it('thân gửi đúng, tên gọn khoảng trắng, không có mật khẩu', async () => {
      const { fill, press, one, $$ } = await setup();
      await fill({ 'Tên rạp': '  Rạp   Sen Hồng ', 'Tên chủ rạp': ' Trần Sen', 'Email chủ rạp': ` ${EMAIL} `, 'Tên miền con': 'Sen-Hong' });
      $$('[role="radio"]')[1].click();
      await press('Tạo rạp');
      expect(one('POST', TENANTS).request.body).toEqual({ name: 'Rạp Sen Hồng', slug: 'sen-hong', ownerName: 'Trần Sen', ownerEmail: EMAIL, brandColor: '#2f80ed' });
    });

    it('bấm hai lần chỉ một POST, đang gửi thì khóa mọi ô', async () => {
      const { fill, button, settle, box, calls, $, $$, press } = await setup();
      await fill();
      const b = button('Tạo rạp')!;
      b.click();
      b.click();
      $<HTMLFormElement>('main form')!.requestSubmit();
      await settle();
      expect(calls()).toEqual([`POST ${TENANTS}`]);
      expect([b.disabled, ...Object.keys(FILLED).map((l) => box(l).readOnly), ...$$<HTMLButtonElement>('main [role="radio"], main .ad-drop').map((x) => x.disabled)]).toEqual(Array(12).fill(true));
      await expect(press('Tạo rạp')).rejects.toThrow();
    });

    it('xong: hiện ngay mật khẩu tạm cho chủ rạp, không còn gì chưa lưu, hỏi lại danh sách', async () => {
      const { fill, press, post, $, dialog, box, calls, go, router } = await setup();
      await fill();
      await press('Tạo rạp');
      await post((r) => r.flush(created()));
      expect(dialog()).toBe('Mật khẩu tạm của Trần Sen');
      expect(text($('.cb-dialog__desc'))).toBe(`Gửi cho chủ rạp cùng email đăng nhập ${EMAIL}. Mật khẩu có hiệu lực 48 giờ.`);
      expect($<HTMLInputElement>('input[aria-label="Mật khẩu tạm"]')!.value).toBe(SECRET);
      expect([box('Tên rạp').value, calls()]).toEqual(['', [`GET ${OVERVIEW_URL}`]]);
      await go('/rap/t1');
      expect(router.url).toBe('/rap/t1');
    });

    it('đóng hộp: sang chi tiết rạp, mật khẩu không còn ở đâu', async () => {
      const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
      const { fill, press, post, leaked, button, settle, router, said } = await setup();
      await fill();
      await press('Tạo rạp');
      await post((r) => r.flush(created()));
      expect(leaked()).toBe(true);
      const close = button('Đóng')!;
      close.click();
      close.click();
      await settle();
      expect([router.url, leaked(), said()]).toEqual(['/rap/t9', false, []]);
      expect(JSON.stringify(logs.map((l) => l.mock.calls))).not.toContain(SECRET);
      logs.forEach((l) => l.mockRestore());
    });

    it('server không trả mật khẩu tạm: sang chi tiết mời cấp lại thay vì hiện hộp trống', async () => {
      const { fill, press, post, router, dialog } = await setup();
      await fill();
      await press('Tạo rạp');
      await post((r) => r.flush({ ...created(), owner: { ...owner(), tempPassword: null } }));
      expect([router.url, dialog()]).toEqual(['/rap/t9?cap-lai=1', '']);
    });

    it('server chê email: gắn vào ô email, focus về đó, sửa là hết, gõ lại đúng giá trị cũ thì báo lại', async () => {
      const { fill, press, post, errors, box, type, calls } = await setup();
      await fill();
      await press('Tạo rạp');
      await post(refuse(400, 'VALIDATION_FAILED', 'Email đã được dùng', { fields: { ownerEmail: 'đã tồn tại' } }));
      expect([errors(), document.activeElement, calls()]).toEqual([['', '', 'Email đã tồn tại', ''], box('Email chủ rạp'), []]);
      await type('Email chủ rạp', 'khac@sen-hong.example.com');
      expect(errors()).toEqual(['', '', '', '']);
      await type('Email chủ rạp', EMAIL);
      expect(errors()).toEqual(['', '', 'Email đã tồn tại', '']);
    });

    it.each([
      ['SLUG_RESERVED', 400, '“sen-hong” là tên dành riêng của hệ thống. Chọn tên khác.'],
      ['SLUG_INVALID', 400, FORM],
    ])('%s gắn vào ô tên miền con', async (code, status, want) => {
      const { fill, press, post, wrong, box, free } = await setup();
      await fill();
      await press('Tạo rạp');
      await post(refuse(status, code));
      expect([wrong('Tên miền con'), document.activeElement, free()]).toEqual([want, box('Tên miền con'), '']);
    });

    it('SLUG_TAKEN vì rạp khác có trước: gắn vào ô, hết khi sửa, gõ lại thì báo lại', async () => {
      const { fill, press, post, ask, wrong, box, type, calls, alert } = await setup();
      await fill();
      await press('Tạo rạp');
      await post(refuse(409, 'SLUG_TAKEN'));
      await ask(list(mine({ id: 't5', createdAt: '2026-11-02T03:00:00Z' })));
      expect([wrong('Tên miền con'), document.activeElement, alert(), calls()]).toEqual([TAKEN, box('Tên miền con'), '', []]);
      await type('Tên miền con', 'sen-hong-2');
      expect(wrong('Tên miền con')).toBe('');
      await type('Tên miền con', 'sen-hong');
      expect(wrong('Tên miền con')).toBe(TAKEN);
    });

    it('SLUG_TAKEN lần đầu mà không hỏi lại được thì vẫn báo trùng tên', async () => {
      const { fill, press, post, ask, wrong } = await setup();
      await fill();
      await press('Tạo rạp');
      await post(refuse(409, 'SLUG_TAKEN'));
      await ask(lose);
      expect(wrong('Tên miền con')).toBe(TAKEN);
    });

    it('bị từ chối vì lý do khác thì hiện câu của server, bấm lại được', async () => {
      const { fill, press, post, alert, button } = await setup();
      await fill();
      await press('Tạo rạp');
      await post(refuse(403, 'FORBIDDEN', 'Bạn không có quyền'));
      expect([alert(), document.activeElement]).toEqual(['Bạn không có quyền', button('Tạo rạp')]);
    });

    it('dịch vụ khác chưa nhận: server đã bỏ lần tạo này nên không phải tìm lại', async () => {
      const { fill, press, post, alert, calls } = await setup();
      await fill();
      await press('Tạo rạp');
      await post(refuse(502, 'SYNC_FAILED'));
      expect([alert(), calls()]).toEqual(['Chưa tạo được rạp. Dịch vụ đặt vé hoặc cổng thanh toán chưa nhận, bạn thử lại sau nhé.', []]);
    });

    it('hết phiên lúc gửi: chỉ có hộp hết phiên, chữ đã điền còn nguyên', async () => {
      const { fill, press, post, answer, alert, box, session, button } = await setup();
      await fill();
      await press('Tạo rạp');
      await post(refuse(401));
      await answer('POST', `${AUTH}/refresh`, (r) => r.flush(...REFUSED));
      expect([session.state(), alert(), box('Tên rạp').value, button('Tạo rạp')!.disabled]).toEqual(['expired', '', 'Rạp Sen Hồng', false]);
    });
  });

  describe('mất phản hồi lúc tạo', () => {
    const send = async (act: (r: TestRequest) => void = lose) => {
      const t = await setup();
      await t.fill();
      await t.press('Tạo rạp');
      await t.post(act);
      return t;
    };
    const invited = (t: Page) => expect([t.router.url, t.dialog(), t.said()]).toEqual(['/rap/t9?cap-lai=1', '', []]);

    it.each([
      ['mất mạng', lose],
      ['server lỗi giữa chừng', refuse(500)],
      ['cổng vào hết giờ', refuse(504)],
      ['thân trả lời hỏng', (r: TestRequest) => r.error(new ProgressEvent('error'), { status: 201, statusText: 'Created' })],
      // trình duyệt tự gửi lại khi kết nối cũ đứt: lần sau đụng chính rạp của lần trước
      ['trùng tên với chính rạp vừa tạo', refuse(409, 'SLUG_TAKEN')],
    ])('tạo mất phản hồi mà rạp đã có: sang chi tiết và mời cấp lại mật khẩu tạm (%s)', async (_, act) => {
      const t = await send(act);
      expect(t.button('Tạo rạp')!.disabled).toBe(true);
      await t.ask(list(mine()));
      await t.answer('GET', MINE, detail(EMAIL.toUpperCase()));
      invited(t);
    });

    it('rạp chưa có: báo lý do, bấm lại thì tìm trước rồi mới gửi', async () => {
      const t = await send();
      await t.ask(list());
      expect([t.alert(), t.box('Tên rạp').value, document.activeElement]).toEqual([LATER, 'Rạp Sen Hồng', t.button('Tạo rạp')]);
      await t.press('Tạo rạp');
      expect(t.alert()).toBe('');
      await t.ask(list());
      await t.post((r) => r.flush(created()));
      expect(t.dialog()).toBe('Mật khẩu tạm của Trần Sen');
    });

    it('server lỗi mà rạp chưa có thì nói đúng lý do', async () => {
      const t = await send(refuse(500));
      await t.ask(list());
      expect(t.alert()).toBe('Máy chủ đang lỗi nên chưa tạo được. Bạn bấm lại nhé.');
    });

    it('không hỏi lại được: nói chưa rõ; bấm lần nữa mà rạp đã có thì không gửi thêm', async () => {
      const t = await send();
      await t.ask(lose);
      // tên có thể vừa thành của rạp này nên không nói còn trống, dù danh sách mới tải
      expect([t.alert(), t.free()]).toEqual([UNKNOWN, 'Trang bán vé sẽ ở sen-hong']);
      await t.press('Tạo rạp');
      await t.ask(lose);
      expect([t.alert(), t.calls()]).toEqual([UNKNOWN, []]);
      await t.press('Tạo rạp');
      await t.ask(list(mine()));
      await t.answer('GET', MINE, detail());
      invited(t);
      expect(t.ctrl.match((r) => r.method === 'POST')).toEqual([]);
    });

    it('thấy rạp mà không hỏi được ai là chủ thì cũng là chưa rõ', async () => {
      const t = await send();
      await t.ask(list(mine()));
      await t.answer('GET', MINE, refuse(500));
      expect([t.alert(), t.wrong('Tên miền con'), t.router.url]).toEqual([UNKNOWN, '', '/rap/moi']);
    });

    it('chưa rõ mà danh sách tự làm mới đã có rạp đó: không báo trùng tên, vẫn bấm lại được', async () => {
      const t = await send();
      await t.ask(lose);
      window.dispatchEvent(new Event('online'));
      await t.settle();
      await t.ask(list(mine()));
      await t.leave('Tên miền con');
      expect([t.wrong('Tên miền con'), t.free()]).toEqual(['', 'Trang bán vé sẽ ở sen-hong']);
      await t.press('Tạo rạp');
      await t.ask(list(mine()));
      await t.answer('GET', MINE, detail());
      invited(t);
    });

    it('lần trước ghi xong muộn: bấm lại bị SLUG_TAKEN do chính mình thì sang chi tiết', async () => {
      const t = await send();
      await t.ask(list());
      await t.press('Tạo rạp');
      await t.ask(list());
      await t.post(refuse(409, 'SLUG_TAKEN'));
      await t.ask(list(mine()));
      await t.answer('GET', MINE, detail());
      invited(t);
    });

    it('bấm lại bị SLUG_TAKEN mà không hỏi được: có thể do chính mình nên là chưa rõ', async () => {
      const t = await send();
      await t.ask(list());
      await t.press('Tạo rạp');
      await t.ask(list());
      await t.post(refuse(409, 'SLUG_TAKEN'));
      await t.ask(lose);
      expect([t.alert(), t.wrong('Tên miền con')]).toEqual([UNKNOWN, '']);
    });

    it('tên đã có từ trước mà danh sách đang xem chưa biết: không nhận nhầm rạp cũ, dù trùng cả email', async () => {
      const t = await send();
      await t.ask(list(mine({ createdAt: new Date(Date.now() - 10 * 60_000).toISOString() })));
      expect([t.router.url, t.wrong('Tên miền con'), t.alert(), t.calls()]).toEqual(['/rap/moi', TAKEN, '', []]);
    });

    it('hai người cùng tạo một tên: rạp của người kia không phải của mình', async () => {
      const t = await send();
      await t.ask(list(mine()));
      await t.answer('GET', MINE, detail('nguoi-khac@example.com'));
      expect([t.router.url, t.wrong('Tên miền con'), t.alert()]).toEqual(['/rap/moi', TAKEN, '']);
      // đổi tên là gửi được ngay
      await t.type('Tên miền con', 'sen-hong-2');
      await t.press('Tạo rạp');
      expect(t.calls()).toEqual([`POST ${TENANTS}`]);
    });

    it('giờ máy chạy sai vẫn nhận ra rạp vừa tạo, vì so theo giờ server', async () => {
      const t = await setup();
      const hour = 3_600_000;
      TestBed.inject(ServerClock).observe(new Date(Date.now() - hour).toUTCString());
      await t.fill();
      await t.press('Tạo rạp');
      await t.post(lose);
      await t.ask(list(mine({ createdAt: new Date(Date.now() - hour).toISOString() })));
      await t.answer('GET', MINE, detail());
      invited(t);
    });

    it('chưa rõ rồi đổi sang tên khác: thấy rạp lần trước thì sang rạp đó và nói rõ', async () => {
      const t = await send();
      await t.ask(lose);
      await t.type('Tên rạp', 'Rạp Sen Trắng');
      await t.type('Tên miền con', 'sen-trang');
      await t.press('Tạo rạp');
      await t.ask(list(mine()));
      await t.answer('GET', MINE, detail());
      expect([t.router.url, t.said()]).toEqual(['/rap/t9?cap-lai=1', ['Lần bấm trước đã tạo xong Rạp Sen Hồng (sen-hong), nên chưa tạo sen-trang.']]);
      expect(t.ctrl.match((r) => r.method === 'POST')).toEqual([]);
    });

    const OTHER = 'sua-lai@sen-hong.example.com';
    const FIRST = 'Lần bấm trước đã tạo xong Rạp Sen Hồng (sen-hong), nên';
    const KEPT = `${FIRST} chỗ bạn sửa sau đó chưa được lưu.`;
    const OLD_EMAIL = `Email đăng nhập của chủ rạp là ${EMAIL}, không phải ${OTHER}.`;

    describe('sửa form rồi bấm lại, hóa ra lần trước đã tạo xong: nói rõ rạp đang mang gì', () => {
      const edits: [string, Partial<typeof FILLED>, string][] = [
        ['email', { 'Email chủ rạp': OTHER }, `${KEPT} ${OLD_EMAIL}`],
        ['tên rạp', { 'Tên rạp': 'Rạp Sen Trắng' }, KEPT],
        ['tên chủ rạp', { 'Tên chủ rạp': 'Trần Thị Sen' }, `${KEPT} Tên chủ rạp đang là Trần Sen.`],
        ['mọi thứ', { 'Tên rạp': 'Rạp Sen Trắng', 'Tên chủ rạp': 'Lê Trắng', 'Email chủ rạp': OTHER, 'Tên miền con': 'sen-trang' }, `${FIRST} chưa tạo sen-trang. Tên chủ rạp đang là Trần Sen. ${OLD_EMAIL}`],
      ];
      /** Lần đầu mất phản hồi mà chưa thấy rạp, sửa ô, bấm lại. */
      const edited = async (over: Partial<typeof FILLED>) => {
        const t = await send();
        await t.ask(list());
        for (const [label, value] of Object.entries(over)) await t.type(label, value);
        await t.press('Tạo rạp');
        return t;
      };

      it.each(edits)('%s: thấy rạp trước khi gửi', async (_, over, want) => {
        const t = await edited(over);
        await t.ask(list(mine()));
        await t.answer('GET', MINE, detail());
        expect([t.router.url, t.toasts.toasts().map((x) => [x.message, x.duration])]).toEqual(['/rap/t9?cap-lai=1', [[want, 0]]]);
        expect(t.ctrl.match((r) => r.method === 'POST')).toEqual([]);
      });

      it.each(edits.slice(0, 3))('%s: server ghi muộn nên lần sau bị trùng tên với chính mình', async (_, over, want) => {
        const t = await edited(over);
        await t.ask(list());
        await t.post(refuse(409, 'SLUG_TAKEN'));
        await t.ask(list(mine()));
        await t.answer('GET', MINE, detail());
        expect([t.router.url, t.said()]).toEqual(['/rap/t9?cap-lai=1', [want]]);
      });

      it('email chỉ khác chữ hoa, tên chỉ khác khoảng trắng thì không phải là sửa', async () => {
        const t = await edited({ 'Email chủ rạp': ` ${EMAIL.toUpperCase()}`, 'Tên rạp': 'Rạp  Sen Hồng ' });
        await t.ask(list(mine()));
        await t.answer('GET', MINE, detail());
        invited(t);
      });

      it('đã rời trang mới biết: thông báo mời cấp lại cũng nói', async () => {
        const t = await edited({ 'Email chủ rạp': OTHER });
        await t.go('/rap/t1');
        await t.press('Rời trang');
        await t.ask(list(mine()));
        await t.answer('GET', MINE, detail());
        expect(t.toasts.toasts()).toMatchObject([{ message: `${KEPT} ${OLD_EMAIL} Chưa ai thấy mật khẩu tạm của chủ rạp.`, action: 'Cấp lại mật khẩu', duration: 0 }]);
      });
    });

    it('rạp đã có mà chưa mở được trang chi tiết: thông báo giữ lại, bấm vào đó là tới', async () => {
      const t = await send();
      const nav = vi.spyOn(t.router, 'navigate').mockRejectedValueOnce(new Error('x'));
      await t.ask(list(mine()));
      await t.answer('GET', MINE, detail());
      expect(t.toasts.toasts()).toMatchObject([{ message: UNSEEN, action: 'Cấp lại mật khẩu', duration: 0 }]);
      nav.mockRestore();
      t.toasts.act(t.toasts.toasts()[0].id);
      await t.settle();
      expect(t.router.url).toBe('/rap/t9?cap-lai=1');
    });
  });

  describe('logo', () => {
    it.each([
      [image('logo.svg', 'image/svg+xml'), 'Chỉ nhận ảnh JPG, PNG hoặc WebP.', { w: 512, h: 512 }],
      [image(), 'Ảnh này 100 × 100 px, cần tối thiểu 256 × 256 px.', { w: 100, h: 100 }],
    ])('ảnh không dùng được thì báo ngay khi chọn (%#)', async (file, want, size) => {
      const { pick, $ } = await setup({ size });
      await pick(file);
      expect([text($('.tn-logo-error')), $('main img')]).toEqual([want, null]);
    });

    it('chọn thì xem trước, chưa tải lên; tạo xong mới tải, không chờ tải để hiện mật khẩu', async () => {
      const { pick, $, fill, press, post, calls, one, dialog, ask } = await setup();
      const file = image();
      await pick(file);
      expect([$<HTMLImageElement>('main img')!.src, calls()]).toEqual(['blob:logo', []]);
      expect(text($('main .ad-drop'))).toContain('logo.png');
      await fill();
      await press('Tạo rạp');
      await post((r) => r.flush(created()));
      const upload = one('POST', `${MINE}/logo`);
      expect([dialog(), (upload.request.body as FormData).get('file')]).toEqual(['Mật khẩu tạm của Trần Sen', file]);
      await ask(list(mine()));
      upload.flush(mine({ logoUrl: '/x.png' }));
      await press('Đóng');
      expect([calls(), vi.mocked(URL.revokeObjectURL).mock.calls]).toEqual([[`GET ${OVERVIEW_URL}`, `GET ${MINE}`], [['blob:logo']]]);
    });

    it('tải logo lỗi: mật khẩu vẫn hiện, thông báo giữ tới khi đóng', async () => {
      const { pick, fill, press, post, answer, dialog, toasts } = await setup();
      await pick(image());
      await fill();
      await press('Tạo rạp');
      await post((r) => r.flush(created()));
      await answer('POST', `${MINE}/logo`, lose);
      expect(dialog()).toBe('Mật khẩu tạm của Trần Sen');
      expect(toasts.toasts()).toMatchObject([{ message: LOGO_LOST, duration: 0 }]);
    });

    it('mất phản hồi mà rạp đã có thì vẫn tải logo đã chọn lên', async () => {
      const t = await setup();
      await t.pick(image());
      await t.fill();
      await t.press('Tạo rạp');
      await t.post(lose);
      await t.ask(list(mine()));
      await t.answer('GET', MINE, detail());
      expect(t.calls()).toContain(`POST ${MINE}/logo`);
    });

    it('kéo ảnh vào, rồi Xóa: focus về ô chọn ảnh', async () => {
      const { $, press, settle } = await setup();
      const drop = new Event('drop', { bubbles: true, cancelable: true });
      Object.assign(drop, { dataTransfer: { files: [image('keo.webp', 'image/webp')] } });
      $('.ad-drop')!.dispatchEvent(drop);
      await settle();
      // không chặn thì trình duyệt mở ảnh thay cho trang
      expect([drop.defaultPrevented, text($('.ad-drop')).includes('keo.webp')]).toEqual([true, true]);
      await press('Xóa logo');
      expect([$('main img'), document.activeElement]).toEqual([null, $('.ad-drop')]);
    });
  });

  describe('rời trang', () => {
    it('chưa điền gì thì đi luôn; đã điền thì hỏi, Ở lại giữ chữ', async () => {
      const { type, go, router, dialog, press, box } = await setup();
      await type('Tên rạp', 'Rạp Sen');
      await go('/rap/t1');
      expect([router.url, dialog()]).toEqual(['/rap/moi', 'Bạn có thay đổi chưa lưu']);
      await press('Ở lại');
      expect([router.url, box('Tên rạp').value]).toEqual(['/rap/moi', 'Rạp Sen']);
      await type('Tên rạp', '');
      await go('/rap/t1');
      expect(router.url).toBe('/rap/t1');
    });

    it.each([
      ['màu', async (t: Page) => t.$$('[role="radio"]')[2].click()],
      ['logo', async (t: Page) => t.pick(image())],
    ])('chỉ đổi %s cũng là chưa lưu', async (_, act) => {
      const t = await setup();
      await act(t);
      await t.go('/rap/t1');
      expect(t.dialog()).toBe('Bạn có thay đổi chưa lưu');
    });

    it('bấm Đăng xuất khi đang điền: hộp hỏi hiện ra, Rời trang thì đăng xuất', async () => {
      const t = await setup();
      await t.type('Tên rạp', 'Rạp Sen');
      t.$('.ad-top button[aria-expanded]')!.click();
      await t.settle();
      await t.press('Đăng xuất');
      expect([t.dialog(), t.session.state()]).toEqual(['Bạn có thay đổi chưa lưu', 'in']);
      await t.press('Rời trang');
      await vi.waitFor(() => expect(t.router.url).toBe('/dang-nhap'));
      expect(t.session.state()).toBe('out');
    });

    it('đang gửi: hộp hỏi nói rõ sẽ không thấy mật khẩu; tạo xong lúc đang hỏi thì ở lại và hiện mật khẩu', async () => {
      const t = await setup();
      await t.fill();
      await t.press('Tạo rạp');
      await t.go('/rap/t1');
      expect(text(t.$('.cb-dialog__desc'))).toContain('Đang tạo rạp. Rời trang bây giờ thì bạn không thấy mật khẩu tạm của chủ rạp.');
      await t.post((r) => r.flush(created()));
      expect([t.$$('.cb-dialog__title').map(text), t.router.url]).toEqual([['Mật khẩu tạm của Trần Sen'], '/rap/moi']);
    });

    it('rời trang khi hộp mật khẩu còn mở: nhắc cách lấy mật khẩu khác, thông báo không có mật khẩu', async () => {
      const t = await setup();
      await t.fill();
      await t.press('Tạo rạp');
      await t.post((r) => r.flush(created()));
      await t.go('/rap/t1');
      expect(t.toasts.toasts()).toMatchObject([{ message: 'Đã tạo Rạp Sen Hồng. Nếu chưa kịp chép mật khẩu tạm của chủ rạp thì bạn cấp lại nhé.', action: 'Cấp lại mật khẩu', duration: 0 }]);
      expect([t.router.url, t.leaked()]).toEqual(['/rap/t1', false]);
    });

    /** Bấm tạo rồi rời trang khi chưa có trả lời. */
    const walkOut = async (logo?: File) => {
      const t = await setup();
      await t.fill();
      if (logo) await t.pick(logo);
      await t.press('Tạo rạp');
      await t.go('/rap/t1');
      await t.press('Rời trang');
      expect(t.router.url).toBe('/rap/t1');
      return t;
    };

    it('đã rời trang rồi mới tạo xong: thông báo giữ tới khi đóng, không có mật khẩu, bấm là tới chỗ cấp lại', async () => {
      const t = await walkOut(image());
      await t.post((r) => r.flush(created()));
      expect(t.toasts.toasts()).toMatchObject([{ message: UNSEEN, action: 'Cấp lại mật khẩu', duration: 0 }]);
      expect([t.leaked(), t.dialog()]).toEqual([false, '']);
      expect(t.calls()).toContain(`POST ${MINE}/logo`);
      t.toasts.act(t.toasts.toasts()[0].id);
      await t.settle();
      expect(t.router.url).toBe('/rap/t9?cap-lai=1');
    });

    it.each<[string, (t: Page) => Promise<void>, string[]]>([
      ['mất phản hồi, rạp đã có', async (t) => (await t.post(lose), await t.ask(list(mine())), await t.answer('GET', MINE, detail())), [UNSEEN]],
      ['mất phản hồi, rạp chưa có', async (t) => (await t.post(lose), await t.ask(list())), ['Chưa tạo được Rạp Sen Hồng. Mất kết nối mạng.']],
      [
        'mất phản hồi, không hỏi được',
        async (t) => (await t.post(lose), await t.ask(lose)),
        ['Chưa rõ đã tạo Rạp Sen Hồng chưa. Nếu có trong Danh sách rạp thì bạn mở ra rồi cấp lại mật khẩu tạm cho chủ rạp nhé.'],
      ],
      [
        'server chê email',
        async (t) => t.post(refuse(400, 'VALIDATION_FAILED', 'x', { fields: { ownerEmail: 'đã tồn tại' } })),
        ['Chưa tạo được Rạp Sen Hồng. Email đã tồn tại.'],
      ],
      ['trùng tên', async (t) => (await t.post(refuse(409, 'SLUG_TAKEN')), await t.ask(list())), [`Chưa tạo được Rạp Sen Hồng. ${TAKEN}`]],
    ])('đã rời trang, %s: nói đúng kết quả', async (_, act, want) => {
      const t = await walkOut();
      await act(t);
      expect([t.said(), t.toasts.toasts().map((x) => x.duration)]).toEqual([want, [0]]);
    });

    it('rời trang khi còn chưa rõ: nhắc lại ở thông báo; đã rõ là chưa tạo thì thôi', async () => {
      const t = await setup();
      await t.fill();
      await t.press('Tạo rạp');
      await t.post(lose);
      await t.ask(lose);
      // bấm lại mà thiếu ô thì chưa hỏi lại được gì: vẫn là chưa rõ
      await t.type('Tên rạp', '');
      await t.press('Tạo rạp');
      expect(t.alert()).toBe(UNKNOWN);
      await t.go('/rap/t1');
      await t.press('Rời trang');
      expect(t.toasts.toasts()).toMatchObject([{ message: expect.stringContaining('Chưa rõ đã tạo Rạp Sen Hồng chưa.') as string, duration: 0 }]);
      t.toasts.clear();
      await t.go('/rap/moi');
      await t.fill();
      await t.press('Tạo rạp');
      await t.post(lose);
      await t.ask(list());
      await t.go('/rap/t1');
      await t.press('Rời trang');
      expect([t.router.url, t.said()]).toEqual(['/rap/t1', []]);
    });

    it.each<[string, (t: Page) => Promise<void>]>([
      ['đã đăng xuất', async () => undefined],
      [
        'người khác đã đăng nhập',
        async (t) => {
          const login = t.session.login('b@b.c', 'mat-khau', true);
          t.one('POST', `${AUTH}/login`).flush(tokens(5, { ...PLATFORM_USER, id: 'p2' }));
          await login;
        },
      ],
    ])('đăng xuất lúc đang gửi, %s: không báo gì, không tải logo', async (_, next) => {
      const t = await walkOut(image());
      const out = t.session.logout();
      t.one('POST', `${AUTH}/logout`).flush(null);
      await out;
      await next(t);
      await t.post((r) => r.flush(created()));
      expect([t.said(), t.leaked(), t.ctrl.match((r) => r.url.endsWith('/logo'))]).toEqual([[], false, []]);
    });
  });

  describe('người khác đăng nhập ngay tại trang đang mở', () => {
    const sent = async () => {
      const t = await setup();
      await t.fill();
      await t.pick(image());
      await t.press('Tạo rạp');
      return t;
    };

    it('hộp mật khẩu đang mở: mất ngay, không nhắc gì', async () => {
      const t = await sent();
      await t.post((r) => r.flush(created()));
      expect([t.dialog(), t.leaked()]).toEqual(['Mật khẩu tạm của Trần Sen', true]);
      await t.switchUser();
      expect([t.dialog(), t.leaked(), t.said(), t.router.url]).toEqual(['', false, [], '/rap/moi']);
      await t.go('/rap/t1');
      expect([t.router.url, t.said()]).toEqual(['/rap/t1', []]);
    });

    it('phiên tự làm mới mà vẫn là mình: hộp mật khẩu còn nguyên', async () => {
      const t = await sent();
      await t.post((r) => r.flush(created()));
      await t.renewSession();
      expect([t.dialog(), t.leaked()]).toEqual(['Mật khẩu tạm của Trần Sen', true]);
    });

    it.each<[string, (r: TestRequest) => void]>([
      ['tạo xong', (r) => r.flush(created())],
      ['bị từ chối', refuse(403, 'FORBIDDEN', 'Bạn không có quyền')],
    ])('đang gửi, %s: người sau không thấy gì của người trước, tạo rạp của mình được', async (_, act) => {
      const t = await sent();
      const r = t.one('POST', TENANTS);
      await t.switchUser();
      act(r);
      await t.settle();
      expect([t.dialog(), t.leaked(), t.said(), t.alert(), t.box('Tên rạp').value]).toEqual(['', false, [], '', '']);
      t.ctrl.match(OVERVIEW_URL).forEach((x) => x.flush(overview()));
      await t.settle();
      expect(t.ctrl.match((x) => x.url.endsWith('/logo'))).toEqual([]);
      await t.fill();
      await t.pick(image());
      await t.press('Tạo rạp');
      await t.post((x) => x.flush(created()));
      expect([t.dialog(), t.calls()]).toEqual(['Mật khẩu tạm của Trần Sen', expect.arrayContaining([`POST ${MINE}/logo`])]);
    });

    it('đang tìm rạp của lần bấm trước: không gửi tiếp bằng phiên của người sau', async () => {
      const t = await sent();
      await t.post(lose);
      await t.ask(list());
      await t.press('Tạo rạp');
      await t.switchUser();
      await t.ask(list());
      expect([t.calls(), t.alert(), t.said()]).toEqual([[], '', []]);
    });
  });

  describe('mất mạng', () => {
    const setOnLine = (v: boolean) => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
      window.dispatchEvent(new Event(v ? 'online' : 'offline'));
    };

    it('khóa nút tạo và nói vì sao, có mạng lại thì mở; chữ đã điền còn nguyên', async () => {
      const t = await setup();
      await t.fill();
      setOnLine(false);
      await t.settle();
      await t.ask(lose);
      expect([t.alert(), t.button('Tạo rạp')!.disabled]).toEqual(['Mất kết nối mạng. Nút Tạo rạp mở lại khi có mạng.', true]);
      t.$<HTMLFormElement>('main form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await t.press('Thử lại');
      await t.ask(list());
      expect([t.alert(), t.button('Tạo rạp')!.disabled, t.box('Tên rạp').value, t.calls()]).toEqual(['', false, 'Rạp Sen Hồng', []]);
    });

    it('server hỏng phần số liệu thì vẫn cho tạo rạp', async () => {
      const t = await setup();
      for (let i = 0; i < 3; i++) {
        window.dispatchEvent(new Event('online'));
        await t.settle();
        await t.ask(refuse(500));
      }
      await t.fill();
      expect(t.alert()).toBe('');
      await t.press('Tạo rạp');
      expect(t.calls()).toEqual([`POST ${TENANTS}`]);
    });
  });
});
