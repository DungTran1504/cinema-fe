import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TENANT_SLUG, tenantInterceptor } from '@cinema/api-client';
import { TenantStore } from './tenant.store';

function setup(slug: string | null = 'may-xanh') {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([tenantInterceptor])), provideHttpClientTesting(), { provide: TENANT_SLUG, useValue: slug }],
  });
  return { store: TestBed.inject(TenantStore), ctrl: TestBed.inject(HttpTestingController) };
}

const URL = '/api/v1/core/public/tenant';

describe('TenantStore', () => {
  afterEach(() => document.documentElement.removeAttribute('style'));

  it('slug null thì không gọi API', async () => {
    const { store, ctrl } = setup(null);
    expect(await store.ensure()).toBe('notfound');
    ctrl.expectNone(URL);
    expect(store.state()).toBe('notfound');
  });

  it('rạp có thật', async () => {
    const { store, ctrl } = setup();
    const p = store.ensure();
    ctrl.expectOne(URL).flush({ name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: '#2f80ed', maxSeatsPerHold: 6 });
    expect(await p).toBe('ready');
    expect(document.documentElement.style.getPropertyValue('--brand')).toBe('#2073df');
    expect(document.title).toBe('Rạp Mây Xanh');
    expect(store.maxSeats()).toBe(6);
    expect(store.tenant()!.name).toBe('Rạp Mây Xanh');
  });

  it('404 TENANT_NOT_FOUND', async () => {
    const { store, ctrl } = setup();
    const p = store.ensure();
    ctrl.expectOne(URL).flush({ code: 'TENANT_NOT_FOUND', message: 'x', details: {} }, { status: 404, statusText: 'Not Found' });
    expect(await p).toBe('notfound');
  });

  it('404 không có mã (tên miền gốc không có API) cũng là không tìm thấy rạp', async () => {
    const { store, ctrl } = setup();
    const p = store.ensure();
    ctrl.expectOne(URL).flush('<html>404 Not Found</html>', { status: 404, statusText: 'Not Found' });
    expect([await p, store.state()]).toEqual(['notfound', 'notfound']);
  });

  it('đã tải được rạp mà sau đó 404 không có mã thì vẫn giữ rạp đang có', async () => {
    const { store, ctrl } = setup();
    const p = store.ensure();
    ctrl.expectOne(URL).flush({ name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null });
    await p;
    store.pauseOnlineSales();
    ctrl.expectOne(URL).flush('x', { status: 404, statusText: 'Not Found' });
    await new Promise((r) => setTimeout(r));
    expect([store.state(), store.tenant()!.name]).toEqual(['ready', 'R']);
  });

  it('rạp bị khóa: vẫn có tên và màu, chỉ ngưng bán online', async () => {
    const { store, ctrl } = setup();
    const p = store.ensure();
    ctrl.expectOne(URL).flush({ name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: '#2f80ed', onlineSalesEnabled: false, locked: true });
    expect([await p, store.tenant()!.name, store.onlineSales()]).toEqual(['ready', 'Rạp Mây Xanh', false]);
  });

  it('backend cũ trả 403 TENANT_LOCKED: ngưng bán, lần sau hỏi lại; lỗi khác thì không coi là ngưng', async () => {
    const { store, ctrl } = setup();
    const ask = async (status: number, code: string) => {
      const p = store.ensure();
      ctrl.expectOne(URL).flush({ code, message: 'x', details: {} }, { status, statusText: 'x' });
      return [await p, store.onlineSales()];
    };
    expect(await ask(403, 'TENANT_LOCKED')).toEqual(['error', false]);
    expect(await ask(502, 'HTTP_502')).toEqual(['error', true]);
    expect(await ask(403, 'TENANT_LOCKED')).toEqual(['error', false]);
    const p = store.ensure();
    ctrl.expectOne(URL).flush({ name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null });
    expect([await p, store.onlineSales()]).toEqual(['ready', true]);
  });

  it('gọi 2 lần chỉ 1 request; lỗi khác thì gọi lại', async () => {
    const { store, ctrl } = setup();
    const a = store.ensure();
    const b = store.ensure();
    ctrl.expectOne(URL).flush('x', { status: 502, statusText: 'Bad Gateway' });
    expect(await a).toBe('error');
    expect(await b).toBe('error');
    const c = store.ensure();
    ctrl.expectOne(URL).flush({ name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null });
    expect(await c).toBe('ready');
    expect(await store.ensure()).toBe('ready');
    ctrl.expectNone(URL);
  });

  it('thiếu maxSeatsPerHold', async () => {
    const { store, ctrl } = setup();
    const p = store.ensure();
    ctrl.expectOne(URL).flush({ name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null });
    await p;
    expect(store.maxSeats()).toBe(8);
  });
  it('tắt bán online', async () => {
    const { store, ctrl } = setup();
    const p = store.ensure();
    ctrl.expectOne(URL).flush({ name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null, onlineSalesEnabled: false });
    expect(await p).toBe('ready');
    expect(store.onlineSales()).toBe(false);
  });

  it('thiếu cờ thì coi như đang bán', async () => {
    const { store, ctrl } = setup();
    expect(store.onlineSales()).toBe(true);
    const p = store.ensure();
    ctrl.expectOne(URL).flush({ name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null });
    await p;
    expect(store.onlineSales()).toBe(true);
  });

  it('pauseOnlineSales', async () => {
    const { store, ctrl } = setup();
    const p = store.ensure();
    ctrl.expectOne(URL).flush({ name: 'R', slug: 'may-xanh', logoUrl: null, brandColor: null, onlineSalesEnabled: true });
    await p;
    store.pauseOnlineSales();
    expect(store.onlineSales()).toBe(false);
    expect(store.tenant()!.name).toBe('R');
  });
});
