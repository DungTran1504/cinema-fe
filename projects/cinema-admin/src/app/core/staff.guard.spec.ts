import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, staffAuthInterceptor, StaffRole, StaffUser } from '@cinema/api-client';
import { routes } from '../app.routes';
import { FakeResizeObserver } from '../shared/resize-observer.fixture';
import { AUTH, CINEMAS_URL, flushRap, flushStart, KEY, settle, TEMP, TENANT, TENANT_URL, tokens } from './session.fixture';
import { SessionStore } from './session.store';
import { homeOf, internalPath } from './staff.guard';

async function setup() {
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
  const router = TestBed.inject(Router);
  const text = () => harness.fixture.nativeElement.textContent as string;
  return { harness, ctrl, router, text };
}

/** Mở url với token đã lưu của người có các vai trò này; allowed=false: bị chặn trước khi tải rạp. */
async function open(url: string, roles: StaffRole[], allowed = true, over: Partial<StaffUser> = {}) {
  localStorage.setItem(KEY, 'R1');
  const s = await setup();
  const nav = s.harness.navigateByUrl(url);
  await flushStart(s.ctrl, roles, over);
  if (allowed) await flushRap(s.ctrl);
  await nav;
  return s;
}

describe('homeOf', () => {
  it('theo vai trò', () => {
    expect(homeOf(['TICKET_CHECKER', 'CASHIER'])).toBe('/quay');
    expect(homeOf(['TICKET_CHECKER'])).toBe('/soat-ve');
    expect(homeOf(['CASHIER'])).toBe('/quay');
    expect(homeOf(['TENANT_OWNER'])).toBe('/tong-quan');
    expect(homeOf(['CINEMA_MANAGER'])).toBe('/tong-quan');
    expect(homeOf(['CINEMA_MANAGER', 'CASHIER'])).toBe('/tong-quan');
  });
});

describe('internalPath', () => {
  it('nhận đường dẫn trong trang', () => {
    for (const p of ['/', '/quay', '/quay?suat=s1', '/soat-ve?x=//a']) expect(internalPath(p)).toBe(p);
  });

  it('từ chối địa chỉ ngoài và chuỗi lạ', () => {
    const bad = ['', 'quay', 'https://x.y', 'javascript:alert(1)', '//x.y', '///x.y', '/\\x.y', '/quay\\..\\x', '\\\\x.y', '/\t/x.y', '/\n/x.y', '\t//x.y', ' //x.y', '/quay\u0000', '/\u007f/x'];
    for (const p of [...bad, undefined, null, ['/quay', '/soat-ve']]) expect(internalPath(p), JSON.stringify(p)).toBeNull();
  });

  it('không quay lại chính màn Đăng nhập', () => {
    for (const p of ['/dang-nhap', '/dang-nhap?tiep=%2Fquay']) expect(internalPath(p)).toBeNull();
  });

  it('không quay lại màn Đổi mật khẩu', () => {
    for (const p of ['/doi-mat-khau', '/doi-mat-khau?tiep=%2Fquay', '/doi-mat-khau#x']) expect(internalPath(p)).toBeNull();
  });
});

describe('staffGuard', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    FakeResizeObserver.install(); // màn quầy đo khung sơ đồ
  });
  afterEach(() => document.documentElement.removeAttribute('style'));

  it('chưa đăng nhập thì sang Đăng nhập, nhớ trang đang mở, không gọi API', async () => {
    const { harness, ctrl, router } = await setup();
    await harness.navigateByUrl('/quay?suat=s1');
    expect(router.url).toBe('/dang-nhap?tiep=%2Fquay%3Fsuat%3Ds1');
    ctrl.verify();
  });

  it('thu ngân vào quầy, rạp tải bằng Bearer sau khi có phiên', async () => {
    localStorage.setItem(KEY, 'R1');
    const { harness, ctrl, router } = await setup();
    const nav = harness.navigateByUrl('/quay');
    await settle();
    ctrl.expectNone(TENANT_URL);
    ctrl.expectOne(`${AUTH}/refresh`).flush(tokens(2));
    await settle();
    const r = ctrl.match((q) => [TENANT_URL, CINEMAS_URL].includes(q.url));
    expect(r.map((q) => q.request.headers.get('Authorization'))).toEqual(['Bearer A2', 'Bearer A2']);
    r[0].flush(TENANT);
    r[1].flush([]);
    await nav;
    expect(router.url).toBe('/quay');
  });

  it('người soát vé vào quầy', async () => {
    const { harness, router, text } = await open('/quay', ['TICKET_CHECKER'], false);
    harness.detectChanges();
    expect(text()).toContain('Bạn không có quyền xem trang này');
    const home = harness.fixture.nativeElement.querySelector('.cb-state__actions a') as HTMLAnchorElement;
    expect(home.textContent!.trim()).toBe('Về Soát vé');
    expect(home.getAttribute('href')).toBe('/soat-ve');
    expect(router.url).not.toBe('/quay');
  });

  it('thu ngân vào soát vé', async () => {
    const { harness, text } = await open('/soat-ve', ['CASHIER'], false);
    harness.detectChanges();
    expect(text()).toContain('Bạn không có quyền xem trang này');
    expect(text()).toContain('Về Bán tại quầy');
  });

  it('trang quản trị cần đăng nhập: nhớ đủ địa chỉ, kể cả ngày đang xem', async () => {
    const { harness, ctrl, router } = await setup();
    await harness.navigateByUrl('/lich-chieu?ngay=2026-12-25');
    expect(router.url).toBe('/dang-nhap?tiep=%2Flich-chieu%3Fngay%3D2026-12-25');
    ctrl.verify();
  });

  it('thu ngân, soát vé vào trang quản trị', async () => {
    for (const [roles, label, path] of [[['CASHIER'], 'Về Bán tại quầy', '/quay'], [['TICKET_CHECKER'], 'Về Soát vé', '/soat-ve']] as [StaffRole[], string, string][])
      for (const url of ['/tong-quan', '/lich-chieu']) {
        const { harness, text } = await open(url, roles, false);
        harness.detectChanges();
        expect(text(), url).toContain('Bạn không có quyền xem trang này');
        const home = harness.fixture.nativeElement.querySelector('.cb-state__actions a') as HTMLAnchorElement;
        expect([home.textContent!.trim(), home.getAttribute('href')]).toEqual([label, path]);
        expect(harness.fixture.nativeElement.querySelector('app-admin-shell')).toBeNull();
        TestBed.resetTestingModule();
      }
  });

  it('quản lý gặp trang không có quyền thì về Tổng quan', async () => {
    const { harness, router } = await open('/tong-quan', ['CINEMA_MANAGER']);
    expect(router.url).toBe('/tong-quan');
    await harness.navigateByUrl('/khong-co-quyen');
    harness.detectChanges();
    const home = harness.fixture.nativeElement.querySelector('.cb-state__actions a') as HTMLAnchorElement;
    expect([home.textContent!.trim(), home.getAttribute('href')]).toEqual(['Về Tổng quan', '/tong-quan']);
  });

  it('mất mạng: báo lỗi, Thử lại vào đúng trang', async () => {
    localStorage.setItem(KEY, 'R1');
    const { harness, ctrl, router, text } = await setup();
    const nav = harness.navigateByUrl('/quay?suat=s1');
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).error(new ProgressEvent('error'));
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).error(new ProgressEvent('error'));
    await nav;
    harness.detectChanges();
    expect(text()).toContain('Mất kết nối mạng');
    (harness.fixture.nativeElement.querySelector('.cb-state__actions button') as HTMLButtonElement).click();
    await flushStart(ctrl, ['CASHIER']);
    await flushRap(ctrl);
    await harness.fixture.whenStable();
    expect(router.url).toBe('/quay?suat=s1');
    expect(text()).not.toContain('Mất kết nối mạng');
  });

  it('không tải được thông tin rạp thì cũng báo lỗi có Thử lại', async () => {
    localStorage.setItem(KEY, 'R1');
    const { harness, ctrl, text } = await setup();
    const nav = harness.navigateByUrl('/quay');
    await flushStart(ctrl, ['CASHIER']);
    ctrl.expectOne(TENANT_URL).error(new ProgressEvent('error'));
    await nav;
    harness.detectChanges();
    expect(text()).toContain('Mất kết nối mạng');
  });

  it('trang gốc và địa chỉ lạ về màn theo vai trò', async () => {
    const a = await open('/', ['TICKET_CHECKER']);
    expect(a.router.url).toBe('/soat-ve');
    TestBed.resetTestingModule();
    const b = await open('/khong/co', ['CASHIER']);
    expect(b.router.url).toBe('/quay');
    for (const url of ['/', '/khong/co']) {
      TestBed.resetTestingModule();
      const c = await open(url, ['TENANT_OWNER']);
      expect(c.router.url).toBe('/tong-quan');
    }
  });

  it('mật khẩu tạm: mở màn nào cũng về đổi mật khẩu, nhớ địa chỉ', async () => {
    for (const [url, to] of [
      ['/quay?suat=s1', '/doi-mat-khau?tiep=%2Fquay%3Fsuat%3Ds1'],
      ['/soat-ve', '/doi-mat-khau?tiep=%2Fsoat-ve'],
      ['/lich-chieu?ngay=2026-12-25', '/doi-mat-khau?tiep=%2Flich-chieu%3Fngay%3D2026-12-25'],
      // chưa biết vai trò nên chưa biết màn nào là màn đầu
      ['/', '/doi-mat-khau'],
      ['/khong/co', '/doi-mat-khau'],
    ]) {
      const { harness, ctrl, router } = await open(url, [], false, TEMP);
      expect(router.url).toBe(to);
      expect(harness.fixture.nativeElement.querySelector('app-password-page'), url).not.toBeNull();
      ctrl.verify(); // không tải rạp
      TestBed.resetTestingModule();
    }
  });

  it('F5 ở màn đổi mật khẩu thì vẫn ở đó', async () => {
    for (const [roles, over] of [[[], TEMP], [['CASHIER'], {}]] as [StaffRole[], Partial<StaffUser>][]) {
      const { harness, ctrl, router } = await open('/doi-mat-khau?tiep=%2Fquay', roles, false, over);
      expect(router.url).toBe('/doi-mat-khau?tiep=%2Fquay');
      expect(harness.fixture.nativeElement.querySelector('app-password-page')).not.toBeNull();
      ctrl.verify();
      TestBed.resetTestingModule();
    }
  });

  it('chưa đăng nhập mà mở đổi mật khẩu thì sang Đăng nhập, chỉ mang theo trang trong app', async () => {
    for (const [url, to] of [
      ['/doi-mat-khau', '/dang-nhap'],
      ['/doi-mat-khau?tiep=%2Fquay', '/dang-nhap?tiep=%2Fquay'],
      ['/doi-mat-khau?tiep=%2F%2Fevil.example', '/dang-nhap'],
    ]) {
      const { harness, ctrl, router } = await setup();
      await harness.navigateByUrl(url);
      expect(router.url).toBe(to);
      ctrl.verify();
      TestBed.resetTestingModule();
    }
  });

  it('mở đổi mật khẩu lúc mất mạng: có Thử lại, xong vẫn phải đổi và còn nhớ địa chỉ', async () => {
    localStorage.setItem(KEY, 'R1');
    const { harness, ctrl, router, text } = await setup();
    const nav = harness.navigateByUrl('/doi-mat-khau?tiep=%2Fquay');
    for (let i = 0; i < 2; i++) {
      await settle();
      ctrl.expectOne(`${AUTH}/refresh`).error(new ProgressEvent('error'));
    }
    await nav;
    harness.detectChanges();
    expect(text()).toContain('Mất kết nối mạng');
    (harness.fixture.nativeElement.querySelector('.cb-state__actions button') as HTMLButtonElement).click();
    await flushStart(ctrl, [], TEMP);
    await harness.fixture.whenStable();
    expect(router.url).toBe('/doi-mat-khau?tiep=%2Fquay');
    ctrl.verify();
  });
});
