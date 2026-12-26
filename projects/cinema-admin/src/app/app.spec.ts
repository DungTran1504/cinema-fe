import { Location } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ServerClock } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, REFUSED, settle, TEMP, tokens } from '@cinema/staff/testing';
import { App } from './app';
import { appConfig } from './app.config';
import { KEY } from './core/rap.fixture';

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
    const p = session.login('a@b.c', 'mat-khau', true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(1));
    await p;
    return { session, ctrl };
  }

  async function expiredApp() {
    const { session, ctrl } = await signIn();
    TestBed.inject(Location).go('/quay?suat=s1');
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const f = TestBed.createComponent(App);
    const el = f.nativeElement as HTMLElement;
    document.body.appendChild(el);
    f.detectChanges();
    expect(el.querySelector('[role=dialog]')).toBeNull();
    // 401 giữa chừng ⇒ làm mới ⇒ bị từ chối
    TestBed.inject(HttpClient).get('/api/v1/booking/x').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/v1/booking/x').flush({}, { status: 401, statusText: 'x' });
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).flush(...REFUSED);
    const draw = async () => {
      await settle();
      f.detectChanges();
    };
    await draw();
    const dialog = () => el.querySelector<HTMLElement>('[role=dialog]');
    const relogin = () => [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Đăng nhập lại')!;
    return { session, ctrl, go, draw, dialog, relogin };
  }

  it('tạo được App', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('API gắn Bearer, không gửi X-Tenant, đo giờ server', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T12:50:00Z'));
    const { ctrl } = await signIn();
    TestBed.inject(HttpClient).get('/api/v1/core/public/tenant').subscribe();
    const r = ctrl.expectOne('/api/v1/core/public/tenant');
    expect([r.request.headers.get('Authorization'), r.request.headers.has('X-Tenant')]).toEqual(['Bearer A1', false]);
    r.flush({}, { headers: { Date: 'Sat, 12 Dec 2026 12:30:00 GMT' } });
    expect(TestBed.inject(ServerClock).offsetMs).toBe(-20 * 60_000);
  });

  it('hết phiên hiện hộp thoại không đóng được', async () => {
    const { session, go, draw, dialog, relogin } = await expiredApp();
    expect(session.state()).toBe('expired');
    expect(dialog()!.textContent).toContain('Phiên đăng nhập đã hết hạn');
    expect(dialog()!.textContent).toContain('Vì an toàn, bạn cần đăng nhập lại. Bộ lọc và trang đang xem được giữ nguyên.');
    expect(dialog()!.querySelector('[aria-label="Đóng"]')).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await draw();
    expect(dialog()).not.toBeNull();
    relogin().click();
    await draw();
    expect(go).toHaveBeenCalledTimes(1);
    expect(go.mock.calls[0][0].toString()).toBe('/dang-nhap?tiep=%2Fquay%3Fsuat%3Ds1');
    expect(dialog()).toBeNull();
  });

  it('tab khác đã đăng nhập lại thì Đăng nhập lại chỉ đóng hộp thoại', async () => {
    const { session, ctrl, go, draw, dialog, relogin } = await expiredApp();
    localStorage.setItem(KEY, 'R7');
    relogin().click();
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).flush(tokens(8));
    await draw();
    expect([session.state(), localStorage.getItem(KEY)]).toEqual(['in', 'R8']);
    expect(dialog()).toBeNull();
    expect(go).not.toHaveBeenCalled();
  });

  it('tab khác vừa đăng nhập lại bằng mật khẩu tạm thì Đăng nhập lại đưa sang đổi mật khẩu', async () => {
    const { ctrl, go, draw, dialog, relogin } = await expiredApp();
    localStorage.setItem(KEY, 'R7');
    relogin().click();
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).flush(tokens(8, TEMP));
    await draw();
    expect(dialog()).toBeNull();
    expect(go.mock.calls.map(([url]) => url.toString())).toEqual(['/doi-mat-khau?tiep=%2Fquay%3Fsuat%3Ds1']);
  });
});
