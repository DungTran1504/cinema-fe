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

  it('404 TENANT_NOT_FOUND, 403 TENANT_LOCKED', async () => {
    let s = setup();
    let p = s.store.ensure();
    s.ctrl.expectOne(URL).flush({ code: 'TENANT_NOT_FOUND', message: 'x', details: {} }, { status: 404, statusText: 'Not Found' });
    expect(await p).toBe('notfound');
    TestBed.resetTestingModule();
    s = setup();
    p = s.store.ensure();
    s.ctrl.expectOne(URL).flush({ code: 'TENANT_LOCKED', message: 'x', details: {} }, { status: 403, statusText: 'Forbidden' });
    expect(await p).toBe('locked');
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
