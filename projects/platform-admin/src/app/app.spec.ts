import { Location } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ServerClock } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, REFUSED, settle, tokens } from '@cinema/staff/testing';
import { App } from './app';
import { appConfig } from './app.config';
import { overview, OVERVIEW_URL, PLATFORM_USER } from './core/platform.fixture';

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    TestBed.configureTestingModule({ imports: [App], providers: [...appConfig.providers, provideHttpClientTesting(), provideLocationMocks()] });
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  async function signIn() {
    const session = TestBed.inject(SessionStore);
    const ctrl = TestBed.inject(HttpTestingController);
    const login = session.login('a@b.c', 'mat-khau', true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, PLATFORM_USER));
    await login;
    return ctrl;
  }

  it('tạo được App', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('API gắn Bearer, không gửi X-Tenant, đo giờ server', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-26T12:50:00Z'));
    const ctrl = await signIn();
    TestBed.inject(HttpClient).get(OVERVIEW_URL).subscribe();
    const r = ctrl.expectOne(OVERVIEW_URL);
    expect([r.request.headers.get('Authorization'), r.request.headers.has('X-Tenant')]).toEqual(['Bearer A1', false]);
    r.flush({}, { headers: { Date: 'Sat, 26 Dec 2026 12:30:00 GMT' } });
    expect(TestBed.inject(ServerClock).offsetMs).toBe(-20 * 60_000);
  });

  it('hết phiên giữa chừng: hộp thoại hiện trên khung, đăng nhập lại về đúng trang đang mở', async () => {
    const ctrl = await signIn();
    const f = TestBed.createComponent(App);
    const el = f.nativeElement as HTMLElement;
    document.body.appendChild(el);
    const draw = async () => {
      await settle();
      await f.whenStable();
    };
    await TestBed.inject(Router).navigateByUrl('/rap?tim=may');
    await draw();
    ctrl.expectOne(OVERVIEW_URL).flush(overview());
    await draw();
    expect(el.querySelector('[role=dialog]')).toBeNull();
    window.dispatchEvent(new Event('online'));
    await settle();
    ctrl.expectOne(OVERVIEW_URL).flush({}, { status: 401, statusText: 'x' });
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).flush(...REFUSED);
    await draw();
    expect(el.querySelector('[role=dialog]')!.textContent).toContain('Phiên đăng nhập đã hết hạn');
    expect(el.querySelector('app-platform-shell')).not.toBeNull();
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Đăng nhập lại')!.click();
    await draw();
    expect(TestBed.inject(Location).path()).toBe('/dang-nhap?tiep=%2Frap%3Ftim%3Dmay');
  });
});
