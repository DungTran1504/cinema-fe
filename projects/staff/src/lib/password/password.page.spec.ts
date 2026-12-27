import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AUTH_SESSION, staffAuthInterceptor, StaffUser } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { AUTH, PASSWORD_URL, REFUSED, settle, TEMP, tokens } from '../session.fixture';
import { SessionStore } from '../session.store';
import { KEY } from '../staff-app.fixture';
import { UnsavedChanges } from '../unsaved-changes';
import { PasswordPage } from './password.page';

const CURRENT = 'mat-khau-cu';
const NEXT = 'mat-khau-moi';
const UNSURE = 'Chưa rõ đã đổi chưa. Bạn đăng nhập lại: thử mật khẩu mới trước nhé.';
const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const refusal = (status: number, code: string, message: string, details = {}) => [{ code, message, details }, { status, statusText: 'x' }] as const;

interface Options {
  tiep?: unknown;
  user?: Partial<StaffUser>;
}

describe('PasswordPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
    document.documentElement.removeAttribute('style');
  });

  /** Mở trang với phiên access A1, refresh R1; mặc định là tự đổi. */
  async function setup({ tiep, user = {} }: Options = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([staffAuthInterceptor])),
        provideHttpClientTesting(),
        { provide: AUTH_SESSION, useExisting: SessionStore },
      ],
    });
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const ctrl = TestBed.inject(HttpTestingController);
    const session = TestBed.inject(SessionStore);
    const login = session.login('a@b.c', CURRENT, true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, user));
    await login;
    const f = TestBed.createComponent(PasswordPage);
    f.componentRef.setInput('tiep', tiep);
    const el = f.nativeElement as HTMLElement;
    document.body.appendChild(el);
    const draw = async () => {
      await settle();
      f.detectChanges();
      await f.whenStable();
    };
    f.detectChanges();
    await draw();

    const first = user.mustChangePassword ? 'Mật khẩu tạm' : 'Mật khẩu hiện tại';
    const input = (label: string) => {
      const l = [...el.querySelectorAll('label')].find((x) => text(x) === label)!;
      return el.querySelector<HTMLInputElement>('#' + l.htmlFor)!;
    };
    const type = async (label: string, value: string) => {
      input(label).value = value;
      input(label).dispatchEvent(new Event('input'));
      await draw();
    };
    /** Câu lỗi mà ô này trỏ tới; ô không lỗi thì null. */
    const problem = (label: string) => {
      const i = input(label);
      return i.getAttribute('aria-invalid') === 'true' ? text(el.querySelector('#' + i.getAttribute('aria-describedby'))) : null;
    };
    const button = (name: string) => [...el.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? text(b)) === name);
    const submitButton = () => el.querySelector<HTMLButtonElement>('button[type=submit]')!;
    const submit = async (current = CURRENT, next = NEXT, again = next) => {
      await type(first, current);
      await type('Mật khẩu mới', next);
      await type('Nhập lại mật khẩu mới', again);
      submitButton().click();
      await draw();
    };
    const alerts = () => [...el.querySelectorAll('[role=alert]')].map(text);
    const toasts = () => TestBed.inject(ToastService).toasts().map((t) => [t.tone, t.message]);
    const targets = () => go.mock.calls.map(([url]) => url.toString());
    return { f, el, ctrl, go, session, draw, input, type, problem, button, submitButton, submit, alerts, toasts, targets };
  }

  it('bị bắt đổi: nói rõ lý do, ô đầu là Mật khẩu tạm, chỉ có lối Đăng xuất', async () => {
    const { el, input, button } = await setup({ user: TEMP });
    expect(text(el.querySelector('h1'))).toBe('Đổi mật khẩu');
    expect(text(el.querySelector('.ad-sub'))).toBe('Bạn đang dùng mật khẩu tạm. Đặt mật khẩu của riêng bạn để bắt đầu.');
    expect([...el.querySelectorAll('label')].map(text)).toEqual(['Mật khẩu tạm', 'Mật khẩu mới', 'Nhập lại mật khẩu mới']);
    expect(['Mật khẩu tạm', 'Mật khẩu mới', 'Nhập lại mật khẩu mới'].map((l) => [input(l).type, input(l).autocomplete])).toEqual([
      ['password', 'current-password'],
      ['password', 'new-password'],
      ['password', 'new-password'],
    ]);
    expect(text(el.querySelector('#' + input('Mật khẩu mới').getAttribute('aria-describedby')))).toBe('Từ 8 ký tự');
    expect([button('Đăng xuất'), button('Hủy')].map((b) => !!b)).toEqual([true, false]);
  });

  it('tự đổi: ô đầu là Mật khẩu hiện tại, Hủy về trang cũ mà không hỏi dù đang gõ dở', async () => {
    const { el, type, button, targets, draw } = await setup({ tiep: '/don-hang?ngay=2026-12-25' });
    expect(el.querySelector('.ad-sub')).toBeNull();
    expect([...el.querySelectorAll('label')].map(text)).toEqual(['Mật khẩu hiện tại', 'Mật khẩu mới', 'Nhập lại mật khẩu mới']);
    expect([button('Đăng xuất'), button('Hủy')].map((b) => !!b)).toEqual([false, true]);
    await type('Mật khẩu hiện tại', CURRENT);
    expect(await TestBed.inject(UnsavedChanges).confirm()).toBe(true);
    button('Hủy')!.click();
    await draw();
    expect(targets()).toEqual(['/don-hang?ngay=2026-12-25']);
  });

  it('mở ra thì focus ô đầu', async () => {
    const { input } = await setup();
    expect(document.activeElement).toBe(input('Mật khẩu hiện tại'));
  });

  it('bỏ trống: báo từng ô, focus ô lỗi đầu tiên, không gọi API', async () => {
    const { ctrl, input, problem, submit } = await setup({ user: TEMP });
    await submit('', '', '');
    expect(['Mật khẩu tạm', 'Mật khẩu mới', 'Nhập lại mật khẩu mới'].map(problem)).toEqual([
      'Bạn nhập mật khẩu tạm nhé',
      'Bạn nhập mật khẩu mới nhé',
      'Bạn nhập lại mật khẩu mới nhé',
    ]);
    expect(document.activeElement).toBe(input('Mật khẩu tạm'));
    ctrl.verify();
  });

  it('mật khẩu mới dưới 8 ký tự', async () => {
    const { ctrl, input, problem, submit } = await setup();
    await submit(CURRENT, '1234567');
    expect([problem('Mật khẩu hiện tại'), problem('Mật khẩu mới'), problem('Nhập lại mật khẩu mới')]).toEqual([null, 'Mật khẩu mới cần từ 8 ký tự', null]);
    expect(document.activeElement).toBe(input('Mật khẩu mới'));
    ctrl.verify();
    await submit(CURRENT, '12345678');
    ctrl.expectOne(PASSWORD_URL);
  });

  it('hai ô mới khác nhau: báo ở ô nhập lại, sửa ô nào cũng hết báo', async () => {
    const { ctrl, input, type, problem, submit } = await setup();
    await submit(CURRENT, NEXT, NEXT + '1');
    expect([problem('Mật khẩu mới'), problem('Nhập lại mật khẩu mới')]).toEqual([null, 'Hai ô mật khẩu mới chưa giống nhau']);
    expect(document.activeElement).toBe(input('Nhập lại mật khẩu mới'));
    ctrl.verify();
    await type('Mật khẩu mới', NEXT + '1');
    expect(problem('Nhập lại mật khẩu mới')).toBeNull();
  });

  it('mật khẩu mới trùng mật khẩu đang dùng', async () => {
    const { ctrl, problem, submit } = await setup();
    await submit(CURRENT, CURRENT);
    expect(problem('Mật khẩu mới')).toBe('Mật khẩu mới phải khác mật khẩu hiện tại');
    ctrl.verify();
  });

  it('quá 72 byte thì báo ngay lúc gõ; đúng 72 byte thì gửi được', async () => {
    const { ctrl, type, problem, submit } = await setup();
    const bytes72 = 'ạ'.repeat(24);
    await type('Mật khẩu mới', bytes72 + 'a');
    expect(problem('Mật khẩu mới')).toBe('Mật khẩu này dài quá, bạn rút ngắn lại nhé. Chữ có dấu tính dài hơn chữ thường.');
    await type('Mật khẩu mới', bytes72);
    expect(problem('Mật khẩu mới')).toBeNull();
    await submit(CURRENT, bytes72 + 'a');
    ctrl.verify();
    await submit(CURRENT, bytes72);
    expect(ctrl.expectOne(PASSWORD_URL).request.body).toEqual({ currentPassword: CURRENT, newPassword: bytes72 });
  });

  it('sai mật khẩu hiện tại: gắn vào ô đầu', async () => {
    const { ctrl, go, input, type, problem, submit, submitButton, draw, alerts } = await setup();
    await submit('sai');
    ctrl.expectOne(PASSWORD_URL).flush(...refusal(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng'));
    await draw();
    expect([problem('Mật khẩu hiện tại'), problem('Mật khẩu mới'), alerts()]).toEqual(['Mật khẩu hiện tại không đúng', null, []]);
    expect(document.activeElement).toBe(input('Mật khẩu hiện tại'));
    expect(submitButton().hasAttribute('disabled')).toBe(false);
    expect(go).not.toHaveBeenCalled();
    await type('Mật khẩu hiện tại', CURRENT);
    expect(problem('Mật khẩu hiện tại')).toBeNull();
  });

  it('sai mật khẩu tạm thì gọi đúng tên ô', async () => {
    const { ctrl, problem, submit, draw } = await setup({ user: TEMP });
    await submit('sai');
    ctrl.expectOne(PASSWORD_URL).flush(...refusal(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng'));
    await draw();
    expect(problem('Mật khẩu tạm')).toBe('Mật khẩu tạm không đúng');
  });

  it('server chê mật khẩu mới: gắn vào ô mật khẩu mới', async () => {
    const { ctrl, input, problem, submit, draw, alerts } = await setup();
    await submit();
    ctrl.expectOne(PASSWORD_URL).flush(...refusal(400, 'VALIDATION_FAILED', 'Mật khẩu mới chưa hợp lệ', { fields: { newPassword: 'tối thiểu 10 ký tự' } }));
    await draw();
    expect([problem('Mật khẩu hiện tại'), problem('Mật khẩu mới'), alerts()]).toEqual([null, 'Mật khẩu mới tối thiểu 10 ký tự', []]);
    expect(document.activeElement).toBe(input('Mật khẩu mới'));
  });

  it('sai nhiều lần bị chặn: hiện câu của server, gửi lại thì câu cũ mất', async () => {
    const { ctrl, problem, submit, draw, alerts } = await setup();
    await submit();
    const message = 'Đăng nhập sai quá nhiều lần, vui lòng thử lại sau 15 phút';
    ctrl.expectOne(PASSWORD_URL).flush(...refusal(429, 'TOO_MANY_ATTEMPTS', message));
    await draw();
    expect([alerts(), problem('Mật khẩu hiện tại')]).toEqual([[message], null]);
    await submit();
    expect(alerts()).toEqual([]);
  });

  it('xong thì vào `tiep`, báo đã đổi, không giữ mật khẩu trên trang', async () => {
    const { ctrl, go, session, input, submit, draw, toasts, el } = await setup({ tiep: '/quay?suat=s1', user: TEMP });
    await submit();
    const r = ctrl.expectOne(PASSWORD_URL);
    expect([r.request.urlWithParams, r.request.headers.get('Authorization')]).toEqual([PASSWORD_URL, 'Bearer A1']);
    r.flush(tokens(9));
    await draw();
    expect(go).toHaveBeenCalledExactlyOnceWith('/quay?suat=s1', { replaceUrl: true });
    expect(toasts()).toEqual([['success', 'Đã đổi mật khẩu']]);
    expect([session.accessToken(), localStorage.getItem(KEY)]).toEqual(['A9', 'R9']);
    // nhãn không đổi giữa chừng lúc màn sau đang tải
    expect(['Mật khẩu tạm', 'Mật khẩu mới', 'Nhập lại mật khẩu mới'].map((l) => input(l).value)).toEqual(['', '', '']);
    expect(el.innerHTML + JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain(NEXT);
  });

  it('xong mà `tiep` là màn vai trò vừa nhận không vào được: về màn theo vai trò', async () => {
    const { ctrl, submit, draw, targets } = await setup({ tiep: '/nhan-vien', user: TEMP });
    await submit();
    ctrl.expectOne(PASSWORD_URL).flush(tokens(2, { roles: ['TICKET_CHECKER'] }));
    await draw();
    expect(targets()).toEqual(['/soat-ve']);
  });

  it('xong mà không có `tiep` dùng được thì về màn theo vai trò vừa nhận', async () => {
    for (const tiep of [undefined, 'https://x.y', '//evil.example', '/doi-mat-khau?tiep=%2Fquay', '/dang-nhap', ['/a', '/b']]) {
      const { ctrl, submit, draw, targets } = await setup({ tiep, user: TEMP });
      await submit();
      ctrl.expectOne(PASSWORD_URL).flush(tokens(9, { roles: ['TENANT_OWNER'] }));
      await draw();
      expect(targets(), JSON.stringify(tiep)).toEqual(['/tong-quan']);
      TestBed.resetTestingModule();
      document.body.replaceChildren();
    }
  });

  it('bấm hai lần chỉ một lời gọi, đang gửi thì khóa form', async () => {
    const { el, ctrl, input, submit, submitButton, button, draw } = await setup();
    await submit();
    submitButton().click();
    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await draw();
    expect([submitButton().getAttribute('aria-busy'), button('Hủy')!.hasAttribute('disabled'), input('Mật khẩu mới').readOnly]).toEqual(['true', true, true]);
    ctrl.expectOne(PASSWORD_URL).flush(tokens(9));
    await draw();
    ctrl.verify();
  });

  it.each([
    ['mất mạng', (ctrl: HttpTestingController) => ctrl.expectOne(PASSWORD_URL).error(new ProgressEvent('error'))],
    ['502', (ctrl: HttpTestingController) => ctrl.expectOne(PASSWORD_URL).flush('<html>', { status: 502, statusText: 'x' })],
  ])('mất phản hồi: không gửi lại, dặn đăng nhập bằng mật khẩu mới trước (%s)', async (_name, lose) => {
    const { el, ctrl, go, submit, draw, alerts, toasts } = await setup({ tiep: '/quay' });
    await submit();
    lose(ctrl);
    await draw();
    ctrl.verify();
    expect(alerts()).toEqual([`${UNSURE} Đăng nhập`]);
    const link = el.querySelector<HTMLAnchorElement>('[role=alert] a')!;
    expect([text(link), link.getAttribute('href')]).toEqual(['Đăng nhập', '/dang-nhap?tiep=%2Fquay']);
    expect(document.activeElement).toBe(link);
    expect([go.mock.calls.length, toasts()]).toEqual([0, []]);
    // Bấm lại mà sai mật khẩu hiện tại thì có thể lần trước đã đổi xong: vẫn giữ lời dặn.
    await submit();
    expect(alerts()).toEqual([`${UNSURE} Đăng nhập`]);
    ctrl.expectOne(PASSWORD_URL).flush(...refusal(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng'));
    await draw();
    expect(alerts()).toEqual([`${UNSURE} Đăng nhập`]);
  });

  it('server treo quá 15 giây cũng là chưa rõ', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] }); // rxjs timeout
    const { ctrl, submit, draw, alerts, submitButton } = await setup();
    await submit();
    vi.advanceTimersByTime(14_999);
    await draw();
    expect([alerts(), submitButton().getAttribute('aria-busy')]).toEqual([[], 'true']);
    vi.advanceTimersByTime(1);
    await draw();
    expect([alerts(), submitButton().getAttribute('aria-busy')]).toEqual([[`${UNSURE} Đăng nhập`], null]);
    expect(ctrl.expectOne(PASSWORD_URL).cancelled).toBe(true);
  });

  it('token hết hạn: làm mới rồi gửi lại đúng một lần', async () => {
    const { ctrl, session, submit, draw, targets } = await setup({ tiep: '/quay' });
    await submit();
    ctrl.expectOne(PASSWORD_URL).flush(...refusal(401, 'UNAUTHORIZED', 'x'));
    await draw();
    ctrl.expectOne(`${AUTH}/refresh`).flush(tokens(2));
    await draw();
    const again = ctrl.expectOne(PASSWORD_URL);
    expect(again.request.headers.get('Authorization')).toBe('Bearer A2');
    again.flush(tokens(9));
    await draw();
    ctrl.verify();
    expect([session.accessToken(), localStorage.getItem(KEY), targets()]).toEqual(['A9', 'R9', ['/quay']]);
  });

  it('phiên đã chết: để hộp hết phiên lo, trang không báo thêm', async () => {
    const { ctrl, session, submit, draw, alerts, problem, submitButton } = await setup();
    await submit();
    ctrl.expectOne(PASSWORD_URL).flush(...refusal(401, 'UNAUTHORIZED', 'x'));
    await draw();
    ctrl.expectOne(`${AUTH}/refresh`).flush(...REFUSED);
    await draw();
    ctrl.verify();
    expect([session.state(), alerts(), problem('Mật khẩu hiện tại'), submitButton().hasAttribute('disabled')]).toEqual(['expired', [], null, false]);
  });

  it('rời trang lúc đang gửi: vẫn nhận phiên mới và báo, không kéo về `tiep`', async () => {
    const { f, ctrl, go, session, submit, toasts } = await setup({ tiep: '/quay' });
    await submit();
    f.destroy();
    ctrl.expectOne(PASSWORD_URL).flush(tokens(9));
    await settle();
    expect([session.accessToken(), toasts(), go.mock.calls.length]).toEqual(['A9', [['success', 'Đã đổi mật khẩu']], 0]);
  });

  it('rời trang lúc đang gửi mà mất phản hồi thì báo bằng thông báo nhanh', async () => {
    const { f, ctrl, submit, toasts } = await setup();
    await submit();
    f.destroy();
    ctrl.expectOne(PASSWORD_URL).error(new ProgressEvent('error'));
    await settle();
    expect(toasts()).toEqual([['warning', UNSURE]]);
    expect(TestBed.inject(ToastService).toasts()[0].duration).toBe(0);
  });

  it('ghi rõ đang đổi cho tài khoản nào: tab khác có thể vừa đăng nhập người khác', async () => {
    for (const user of [{}, TEMP]) {
      const { el } = await setup({ user });
      expect(text(el.querySelector('.lg-intro'))).toContain('Tài khoản thu-ngan@example.com');
      TestBed.resetTestingModule();
      document.body.replaceChildren();
      localStorage.clear();
    }
  });

  it('Đăng xuất về Đăng nhập', async () => {
    const { ctrl, session, button, draw, targets } = await setup({ tiep: '/quay', user: TEMP });
    button('Đăng xuất')!.click();
    await draw();
    ctrl.expectOne(`${AUTH}/logout`);
    expect([session.state(), targets()]).toEqual(['out', ['/dang-nhap']]);
  });

  it('hiện từng ô mật khẩu', async () => {
    const { input, button, draw } = await setup();
    const types = () => ['Mật khẩu hiện tại', 'Mật khẩu mới', 'Nhập lại mật khẩu mới'].map((l) => input(l).type);
    const eye = button('Hiện mật khẩu mới')!;
    expect([types(), eye.getAttribute('aria-pressed')]).toEqual([['password', 'password', 'password'], 'false']);
    eye.click();
    await draw();
    expect([types(), eye.getAttribute('aria-pressed')]).toEqual([['password', 'text', 'password'], 'true']);
    expect(button('Hiện mật khẩu hiện tại') && button('Hiện mật khẩu nhập lại')).toBeTruthy();
  });

  it('trình quản lý mật khẩu biết đang đổi cho tài khoản nào', async () => {
    const { el } = await setup();
    const name = el.querySelector<HTMLInputElement>('input[autocomplete=username]')!;
    expect([name.value, name.hidden]).toEqual(['thu-ngan@example.com', true]);
  });

  it('bỏ màu của rạp như màn Đăng nhập', async () => {
    document.documentElement.style.setProperty('--brand', '#123456');
    await setup();
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe('');
  });
});
