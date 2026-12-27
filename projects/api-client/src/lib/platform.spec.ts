import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { ApiError } from './errors';
import { NewTenant } from './models';
import { PlatformApi } from './platform.api';

const BASE = '/api/v1/core/platform';
const NEW: NewTenant = { name: 'Rạp Phù Sa', slug: 'phu-sa', ownerName: 'Minh', ownerEmail: 'chu-rap@phu-sa.example.com', brandColor: null };

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  return { api: TestBed.inject(PlatformApi), ctrl: TestBed.inject(HttpTestingController) };
}

describe('PlatformApi', () => {
  afterEach(() => vi.useRealTimers());

  it('đúng phương thức, đường dẫn và thân', () => {
    const { api, ctrl } = setup();
    const calls: [Observable<unknown>, string, string, unknown][] = [
      [api.overview(), 'GET', 'overview', null],
      [api.tenant('t/1'), 'GET', 'tenants/t%2F1', null],
      [api.create(NEW), 'POST', 'tenants', NEW],
      [api.setStatus('t/1', 'LOCKED'), 'PATCH', 'tenants/t%2F1', { status: 'LOCKED' }],
      [api.resyncMerchant('t/1'), 'PUT', 'tenants/t%2F1/merchant', { regenerateSecret: false }],
      [api.regenerateSecret('t/1'), 'PUT', 'tenants/t%2F1/merchant', { regenerateSecret: true }],
      [api.reissueOwnerPassword('t/1', 'u/1'), 'POST', 'tenants/t%2F1/owners/u%2F1/temp-password', {}],
    ];
    for (const [call, method, path, body] of calls) {
      let got: unknown;
      call.subscribe((v) => (got = v));
      const r = ctrl.expectOne(`${BASE}/${path}`);
      expect([r.request.method, r.request.body], path).toEqual([method, body]);
      r.flush({ id: path });
      expect(got).toEqual({ id: path });
    }
  });

  it('tải logo: gửi trường file, để trình duyệt tự đặt Content-Type', () => {
    const { api, ctrl } = setup();
    api.uploadLogo('t/1', new File(['x'], 'logo.png', { type: 'image/png' })).subscribe();
    const { request } = ctrl.expectOne(`${BASE}/tenants/t%2F1/logo`);
    const body = request.body as FormData;
    expect([request.method, [...body.keys()], (body.get('file') as File).name]).toEqual(['POST', ['file'], 'logo.png']);
    expect([request.headers.has('Content-Type'), request.detectContentTypeHeader()]).toEqual([false, null]);
  });

  it('đọc quá 15 giây, ghi quá 20 giây, tải logo quá 60 giây thành NETWORK', () => {
    vi.useFakeTimers();
    const { api, ctrl } = setup();
    const codes: string[] = [];
    const watch = (kind: string, ...calls: Observable<unknown>[]) => calls.forEach((c) => c.subscribe({ error: (e: ApiError) => codes.push(`${kind} ${e.code}`) }));
    watch('đọc', api.overview(), api.tenant('t1'));
    watch('ghi', api.create(NEW), api.setStatus('t1', 'ACTIVE'), api.resyncMerchant('t1'), api.regenerateSecret('t1'), api.reissueOwnerPassword('t1', 'u1'));
    watch('logo', api.uploadLogo('t1', new Blob(['x'])));
    const all = ctrl.match(() => true);
    expect(all).toHaveLength(8);
    const reads = Array(2).fill('đọc NETWORK');
    const writes = Array(5).fill('ghi NETWORK');
    for (const [ms, want] of [[14_999, []], [1, reads], [4_999, reads], [1, [...reads, ...writes]], [39_999, [...reads, ...writes]], [1, [...reads, ...writes, 'logo NETWORK']]] as const) {
      vi.advanceTimersByTime(ms);
      expect(codes).toEqual(want);
    }
    expect(all.every((r) => r.cancelled)).toBe(true);
  });

  it('lỗi của server thành ApiError, giữ mã', () => {
    const { api, ctrl } = setup();
    let err: unknown;
    api.create(NEW).subscribe({ error: (e) => (err = e) });
    ctrl.expectOne(`${BASE}/tenants`).flush({ code: 'SLUG_TAKEN', message: 'Tên miền con đã có rạp dùng', details: {} }, { status: 409, statusText: 'Conflict' });
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).code).toBe('SLUG_TAKEN');
  });
});
