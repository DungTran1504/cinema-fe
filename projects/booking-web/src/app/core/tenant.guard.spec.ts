import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot } from '@angular/router';
import { TENANT_SLUG } from '@cinema/api-client';
import { saveHold } from '../pages/seats/hold.store';
import { tenantGuard } from './tenant.guard';

function setup(slug: string | null) {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: TENANT_SLUG, useValue: slug }],
  });
  const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const run = (data: Record<string, unknown> = {}, params: Record<string, string> = {}) =>
    TestBed.runInInjectionContext(() => tenantGuard({ data, params } as unknown as ActivatedRouteSnapshot, {} as RouterStateSnapshot)) as Promise<boolean>;
  return { nav, run, ctrl: TestBed.inject(HttpTestingController) };
}

describe('tenantGuard', () => {
  it('không tìm thấy rạp', async () => {
    const { nav, run } = setup(null);
    expect(await run()).toBe(false);
    expect(nav).toHaveBeenCalledWith(['/khong-tim-thay-rap'], { skipLocationChange: true });
  });

  it('rạp tạm ngưng', async () => {
    const { nav, run, ctrl } = setup('may-xanh');
    const p = run();
    ctrl.expectOne('/api/v1/core/public/tenant').flush({ code: 'TENANT_LOCKED', message: 'x', details: {} }, { status: 403, statusText: 'Forbidden' });
    expect(await p).toBe(false);
    expect(nav).toHaveBeenCalledWith(['/rap-tam-ngung'], { skipLocationChange: true });
  });

  it('rạp có thật', async () => {
    const { nav, run, ctrl } = setup('may-xanh');
    const p = run();
    ctrl.expectOne('/api/v1/core/public/tenant').flush({ name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null });
    expect(await p).toBe(true);
    expect(nav).not.toHaveBeenCalled();
  });

  it('rạp tắt bán online: chặn route mua vé, cho qua route tra cứu', async () => {
    const { nav, run, ctrl } = setup('may-xanh');
    const p = run({ sales: true });
    ctrl.expectOne('/api/v1/core/public/tenant').flush({ name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null, onlineSalesEnabled: false });
    expect(await p).toBe(false);
    expect(nav).toHaveBeenCalledWith(['/rap-tam-ngung'], { skipLocationChange: true });
    nav.mockClear();
    expect(await run({})).toBe(true);
    expect(nav).not.toHaveBeenCalled();
  });

  describe('rạp tắt bán online, route thanh toán', () => {
    const off = { name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null, onlineSalesEnabled: false };
    const CHECKOUT = { sales: true, salesAllowHold: true };

    it('tắt bán online mà còn lượt giữ thì vẫn vào được màn thanh toán', async () => {
      localStorage.clear();
      saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T12:00:00Z' });
      const { nav, run, ctrl } = setup('may-xanh');
      const p = run(CHECKOUT, { id: 's1' });
      ctrl.expectOne('/api/v1/core/public/tenant').flush(off);
      expect(await p).toBe(true);
      expect(nav).not.toHaveBeenCalled();
    });

    it('không có lượt giữ của suất đó thì vẫn bị chặn', async () => {
      localStorage.clear();
      saveHold('s2', { holdId: 'h2', holdToken: 't2', expiresAt: '2026-12-12T12:00:00Z' });
      const { nav, run, ctrl } = setup('may-xanh');
      const p = run(CHECKOUT, { id: 's1' });
      ctrl.expectOne('/api/v1/core/public/tenant').flush(off);
      expect(await p).toBe(false);
      expect(nav).toHaveBeenCalledWith(['/rap-tam-ngung'], { skipLocationChange: true });
    });

    it('route mua vé khác vẫn bị chặn dù còn lượt giữ', async () => {
      localStorage.clear();
      saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T12:00:00Z' });
      const { nav, run, ctrl } = setup('may-xanh');
      const p = run({ sales: true }, { id: 's1' });
      ctrl.expectOne('/api/v1/core/public/tenant').flush(off);
      expect(await p).toBe(false);
      expect(nav).toHaveBeenCalledWith(['/rap-tam-ngung'], { skipLocationChange: true });
    });
  });
});
