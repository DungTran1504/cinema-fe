import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, staffAuthInterceptor, StaffUser } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, flushStart, settle, TEMP } from '@cinema/staff/testing';
import { routes } from '../app.routes';
import { KEY, OVERVIEW_URL, PLATFORM_USER } from './platform.fixture';

async function setup() {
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
  const root = harness.fixture.nativeElement as HTMLElement;
  const has = (selector: string) => root.querySelector(selector) !== null;
  return { harness, root, has, ctrl: TestBed.inject(HttpTestingController), router: TestBed.inject(Router) };
}

/** Mở url với token đã lưu của chủ nền tảng. */
async function open(url: string, over: Partial<StaffUser> = {}) {
  localStorage.setItem(KEY, 'R1');
  const s = await setup();
  const nav = s.harness.navigateByUrl(url);
  await flushStart(s.ctrl, ['PLATFORM_ADMIN'], { ...PLATFORM_USER, ...over });
  await nav;
  return s;
}

describe('platformGuard', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('chưa đăng nhập: sang Đăng nhập, nhớ trang đang mở, không gọi API', async () => {
    const { harness, has, ctrl, router } = await setup();
    await harness.navigateByUrl('/rap?tim=may');
    expect([router.url, has('app-login-page')]).toEqual(['/dang-nhap?tiep=%2Frap%3Ftim%3Dmay', true]);
    ctrl.verify();
  });

  it('đã đăng nhập: vào khung ở đúng địa chỉ, không gọi API nào của rạp', async () => {
    for (const url of ['/rap?tim=may', '/rap/moi', '/rap/t1']) {
      const { has, ctrl, router } = await open(url);
      expect([router.url, has('app-platform-shell')]).toEqual([url, true]);
      expect(ctrl.expectOne(OVERVIEW_URL).request.headers.get('Authorization')).toBe('Bearer A2');
      // Chi tiết rạp tự tải phần của nó.
      if (url === '/rap/t1') ctrl.expectOne('/api/v1/core/platform/tenants/t1');
      ctrl.verify();
      TestBed.resetTestingModule();
    }
  });

  it('đang dùng mật khẩu tạm: sang Đổi mật khẩu, nhớ trang đang mở, chưa hỏi số liệu', async () => {
    const { has, ctrl, router } = await open('/rap/moi', TEMP);
    expect([router.url, has('app-password-page')]).toEqual(['/doi-mat-khau?tiep=%2Frap%2Fmoi', true]);
    ctrl.verify();
  });

  it('mất mạng: báo lỗi, địa chỉ giữ nguyên, Thử lại vào đúng trang', async () => {
    localStorage.setItem(KEY, 'R1');
    const { harness, root, has, ctrl, router } = await setup();
    TestBed.inject(Location).go('/rap?tim=may');
    router.initialNavigation();
    for (let i = 0; i < 2; i++) {
      await settle();
      ctrl.expectOne(`${AUTH}/refresh`).error(new ProgressEvent('error'));
    }
    await harness.fixture.whenStable();
    expect(root.textContent).toContain('Mất kết nối mạng');
    // tải lại trang cũng là thử lại
    expect(TestBed.inject(Location).path()).toBe('/rap?tim=may');
    root.querySelector<HTMLButtonElement>('.cb-state__actions button')!.click();
    await flushStart(ctrl, ['PLATFORM_ADMIN'], PLATFORM_USER);
    await harness.fixture.whenStable();
    expect([router.url, has('app-platform-shell')]).toEqual(['/rap?tim=may', true]);
  });

  it('trang gốc và địa chỉ lạ về danh sách rạp', async () => {
    for (const url of ['/', '/tong-quan', '/rap/t1/khong-co']) {
      const { has, router } = await open(url);
      expect([router.url, has('app-platform-shell')], url).toEqual(['/rap', true]);
      TestBed.resetTestingModule();
    }
  });

  it('chuyển trang trong khung cũng kiểm lại phiên', async () => {
    const { harness, router } = await open('/rap');
    void TestBed.inject(SessionStore).logout();
    await harness.navigateByUrl('/rap/moi');
    expect(router.url).toBe('/dang-nhap?tiep=%2Frap%2Fmoi');
  });

  it('F5 ở màn Đổi mật khẩu thì vẫn ở đó', async () => {
    const { has, ctrl, router } = await open('/doi-mat-khau?tiep=%2Frap', TEMP);
    expect([router.url, has('app-password-page')]).toEqual(['/doi-mat-khau?tiep=%2Frap', true]);
    ctrl.verify();
  });
});
