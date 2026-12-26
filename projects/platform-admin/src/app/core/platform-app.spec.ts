import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { ApiError } from '@cinema/api-client';
import { SessionStore, STAFF_APP } from '@cinema/staff';
import { AUTH, settle, staffUser, TEMP, tokens } from '@cinema/staff/testing';
import { appConfig } from '../app.config';
import { routes } from '../app.routes';
import { grafanaUrl, PLATFORM_APP } from './platform-app';
import { KEY, PLATFORM_USER } from './platform.fixture';

const REFUSAL = 'Tài khoản này là của một rạp. Bạn đăng nhập ở trang quản trị rạp nhé.';

describe('PLATFORM_APP', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  function setup() {
    TestBed.configureTestingModule({ providers: [provideRouter(routes, withComponentInputBinding()), provideHttpClient(), provideHttpClientTesting()] });
    return { session: TestBed.inject(SessionStore), ctrl: TestBed.inject(HttpTestingController) };
  }

  it('app.config khai phần riêng của trang nền tảng', () => {
    // test-providers.ts đã khai sẵn cho mọi spec nên thiếu ở app.config thì chỉ chỗ này biết
    expect(appConfig.providers).toContainEqual({ provide: STAFF_APP, useValue: PLATFORM_APP });
  });

  it('chỉ nhận tài khoản không thuộc rạp nào, kể cả khi đang dùng mật khẩu tạm', () => {
    expect(PLATFORM_APP.refuse(staffUser(PLATFORM_USER))).toBeNull();
    expect(PLATFORM_APP.refuse(staffUser({ ...PLATFORM_USER, ...TEMP }))).toBeNull();
    expect(PLATFORM_APP.refuse(staffUser({ roles: ['TENANT_OWNER'] }))).toBe(REFUSAL);
    expect(PLATFORM_APP.refuse(staffUser(TEMP))).toBe(REFUSAL);
  });

  it('chủ rạp đăng nhập: từ chối đúng câu, phiên vừa tạo bị thu hồi, không lưu gì', async () => {
    const { session, ctrl } = setup();
    const login = session.login('chu-rap@example.com', 'mat-khau', true).catch((e: ApiError) => e.message);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles: ['TENANT_OWNER'] }));
    expect(await login).toBe(REFUSAL);
    expect(ctrl.expectOne(`${AUTH}/logout`).request.body).toEqual({ refreshToken: 'R1' });
    expect([session.state(), session.user(), localStorage.length, sessionStorage.length]).toEqual(['unknown', null, 0, 0]);
  });

  it('chủ nền tảng đăng nhập: lưu ở khóa riêng, không đụng phiên của trang quản trị rạp', async () => {
    localStorage.setItem('cb-admin-refresh', 'của trang quản trị rạp');
    const { session, ctrl } = setup();
    const login = session.login('nen-tang@example.com', 'mat-khau', true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, PLATFORM_USER));
    await login;
    expect([session.state(), localStorage.getItem(KEY)]).toEqual(['in', 'R1']);
    expect(localStorage.getItem('cb-admin-refresh')).toBe('của trang quản trị rạp');
  });

  it('đăng nhập xong vào trang đang mở dở, không có thì vào danh sách rạp', () => {
    for (const [tiep, to] of [
      ['/rap/t1?x=1', '/rap/t1?x=1'],
      [undefined, '/rap'],
      ['//evil.example', '/rap'],
      ['https://evil.example', '/rap'],
      ['/dang-nhap', '/rap'],
    ])
      expect(PLATFORM_APP.landing(tiep, ['PLATFORM_ADMIN'])).toBe(to);
  });

  it('màn Đăng nhập: câu của chủ nền tảng ở cả hai cột, không có danh sách vai trò', async () => {
    setup();
    const harness = await RouterTestingHarness.create('/dang-nhap');
    await settle();
    harness.detectChanges();
    const el = harness.fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.lg-intro .ad-sub')?.textContent).toBe('Dành cho chủ nền tảng.');
    expect(el.querySelector('.lg-pitch__sub')?.textContent).toBe('Tạo rạp, theo dõi và khóa rạp trên «Tên nền tảng».');
    expect(el.querySelector('.lg-roles')).toBeNull();
  });
});

describe('grafanaUrl', () => {
  it.each([
    ['platform.x.vn', 'https://grafana.x.vn'],
    ['platform.rap.x.com.vn', 'https://grafana.rap.x.com.vn'],
    ['localhost', null],
    ['platform.localhost', null],
    ['platform.cinema.localhost', null],
    ['127.0.0.1', null],
    ['x.vn', null],
    ['platform', null],
    ['admin.x.vn', null],
  ])('%s ⇒ %s', (host, url) => {
    expect(grafanaUrl(host)).toBe(url);
  });
});
