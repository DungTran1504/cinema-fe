import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { StaffRole } from '@cinema/api-client';
import { AUTH, settle, TEMP, tokens } from '../session.fixture';
import { STAFF_APP } from '../staff-app';
import { KEY, TEST_APP } from '../staff-app.fixture';
import { LoginPage } from './login.page';

describe('LoginPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => document.body.replaceChildren());

  function setup(tiep?: unknown) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const ctrl = TestBed.inject(HttpTestingController);
    const f = TestBed.createComponent(LoginPage);
    f.componentRef.setInput('tiep', tiep);
    const el = f.nativeElement as HTMLElement;
    document.body.appendChild(el);
    f.detectChanges();
    const input = (label: string) => {
      const l = [...el.querySelectorAll('label')].find((x) => x.textContent!.trim() === label)!;
      return el.querySelector<HTMLInputElement>('#' + l.htmlFor)!;
    };
    const refresh = async () => {
      await settle();
      f.detectChanges();
      await f.whenStable();
    };
    const submitButton = () => el.querySelector<HTMLButtonElement>('button[type=submit]')!;
    const submit = async (email = ' thu-ngan@example.com ', password = ' mat khau ') => {
      for (const [l, v] of [['Email', email], ['Mật khẩu', password]] as const) {
        input(l).value = v;
        input(l).dispatchEvent(new Event('input'));
      }
      submitButton().click();
      await refresh();
    };
    const ok = async (roles: StaffRole[] = ['CASHIER']) => {
      await submit();
      ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles }));
      await refresh();
    };
    const button = (name: string) => [...el.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === name)!;
    return { f, el, ctrl, go, input, refresh, submit, submitButton, ok, button };
  }

  it('mỗi trang quản trị có câu riêng ở cột trái', () => {
    const { el } = setup();
    expect(el.querySelector('.lg-art .lg-pitch__sub')!.textContent).toBe(TEST_APP.loginAbout);
  });

  it('cột trái có ô chữ và tên nền tảng', () => {
    const { el } = setup();
    expect([el.querySelector('.lg-mark')!.textContent, el.querySelector('.lg-platform')!.textContent]).toEqual(['CO', 'CineOn']);
  });

  it('trống thì báo lỗi, focus email', async () => {
    const { el, ctrl, input, submit } = setup();
    await submit('  ', '');
    ctrl.verify();
    expect(el.textContent).toContain('Bạn nhập email nhé');
    expect(el.textContent).toContain('Bạn nhập mật khẩu nhé');
    expect(document.activeElement).toBe(input('Email'));
    await submit('a@b.c', '');
    expect(el.textContent).not.toContain('Bạn nhập email nhé');
    expect(document.activeElement).toBe(input('Mật khẩu'));
  });

  it('gửi đúng email và mật khẩu, đang gửi thì khoá nút', async () => {
    const { ctrl, submit, submitButton, el } = setup();
    await submit();
    expect(submitButton().getAttribute('aria-busy')).toBe('true');
    // Enter lần nữa trong lúc chờ
    el.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(ctrl.expectOne(`${AUTH}/login`).request.body).toEqual({ email: 'thu-ngan@example.com', password: ' mat khau ' });
  });

  it('sai mật khẩu hiện lời server', async () => {
    const { el, ctrl, go, submit, refresh, input, submitButton } = setup();
    await submit();
    ctrl.expectOne(`${AUTH}/login`).flush({ code: 'INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không đúng', details: {} }, { status: 401, statusText: 'x' });
    await refresh();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('Email hoặc mật khẩu không đúng');
    expect(submitButton().hasAttribute('disabled')).toBe(false);
    expect(document.activeElement).toBe(input('Mật khẩu'));
    expect(go).not.toHaveBeenCalled();
    await submit();
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  it('về đúng trang cũ', async () => {
    const { go, ok } = setup('/quay?suat=s1');
    await ok();
    expect(go).toHaveBeenCalledExactlyOnceWith('/quay?suat=s1', { replaceUrl: true });
  });

  it('tiep là màn vai trò này không vào được thì về màn theo vai trò, không ra trang không có quyền', async () => {
    const { go, ok } = setup('/nhan-vien');
    await ok(['CASHIER']);
    expect(go).toHaveBeenCalledExactlyOnceWith('/quay', { replaceUrl: true });
  });

  it('tiep lạ thì về màn theo vai trò', async () => {
    for (const tiep of ['https://x.y', '//x.y', '/\\x.y', '/\t/x.y', ['/a', '/b'], undefined]) {
      const { go, ok } = setup(tiep);
      await ok(['TICKET_CHECKER']);
      expect(go, JSON.stringify(tiep)).toHaveBeenCalledExactlyOnceWith('/soat-ve', { replaceUrl: true });
      TestBed.resetTestingModule();
      document.body.replaceChildren();
    }
  });

  it('ghi nhớ mặc định bật, tắt thì chỉ nhớ tới khi đóng tab', async () => {
    const { el, ok } = setup();
    const sw = el.querySelector<HTMLButtonElement>('[role=switch]')!;
    expect(sw.getAttribute('aria-checked')).toBe('true');
    sw.click();
    await ok();
    expect([localStorage.getItem(KEY), sessionStorage.getItem(KEY)]).toEqual([null, 'R1']);
  });

  it('hiện mật khẩu', async () => {
    const { input, button, refresh } = setup();
    const eye = button('Hiện mật khẩu');
    expect([input('Mật khẩu').type, eye.getAttribute('aria-pressed')]).toEqual(['password', 'false']);
    eye.click();
    await refresh();
    expect([input('Mật khẩu').type, eye.getAttribute('aria-pressed')]).toEqual(['text', 'true']);
  });

  it('trình quản lý mật khẩu nhận ra hai ô', () => {
    const { input } = setup();
    expect([input('Email').autocomplete, input('Mật khẩu').autocomplete]).toEqual(['username', 'current-password']);
  });

  it('không có link Quên mật khẩu, danh sách vai trò không phải link', () => {
    const { el } = setup();
    expect(el.textContent).toContain('Sau khi đăng nhập, bạn vào thẳng màn của vai trò mình:');
    expect(el.textContent).toContain('Bán tại quầy');
    expect(el.textContent).not.toContain('Quên mật khẩu');
    expect(el.querySelector('a')).toBeNull();
  });

  it('không có danh sách vai trò thì không vẽ khung', () => {
    TestBed.configureTestingModule({ providers: [{ provide: STAFF_APP, useValue: { ...TEST_APP, loginSub: 'Dành cho chủ nền tảng.', loginHomes: [] } }] });
    const { el } = setup();
    expect(el.querySelector('.ad-sub')!.textContent).toBe('Dành cho chủ nền tảng.');
    expect([el.querySelector('.ad-card'), el.querySelector('ul')]).toEqual([null, null]);
    expect(el.textContent).not.toContain('vai trò');
  });

  it('mật khẩu tạm thì sang đổi mật khẩu, nhớ trang đang mở nếu là trang trong app', async () => {
    for (const [tiep, to] of [
      ['/quay?suat=s1', '/doi-mat-khau?tiep=%2Fquay%3Fsuat%3Ds1'],
      [undefined, '/doi-mat-khau'],
      ['//evil.example', '/doi-mat-khau'],
    ]) {
      const { go, ctrl, submit, refresh } = setup(tiep);
      await submit();
      ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, TEMP));
      await refresh();
      expect(go.mock.calls.map(([url, extras]) => [url.toString(), extras])).toEqual([[to, { replaceUrl: true }]]);
      TestBed.resetTestingModule();
      document.body.replaceChildren();
    }
  });

  it('mật khẩu tạm hết hạn thì hiện câu của server', async () => {
    const { el, ctrl, go, submit, refresh } = setup();
    await submit();
    const message = 'Mật khẩu tạm đã hết hạn. Bạn nhờ chủ rạp cấp lại nhé.';
    ctrl.expectOne(`${AUTH}/login`).flush({ code: 'TEMP_PASSWORD_EXPIRED', message, details: {} }, { status: 401, statusText: 'x' });
    await refresh();
    expect(el.querySelector('[role=alert]')!.textContent).toContain(message);
    expect(go).not.toHaveBeenCalled();
  });
});
