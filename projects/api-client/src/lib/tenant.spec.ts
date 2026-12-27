import { HttpClient, HttpHeaders, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { slugFromHost, TENANT_SLUG, tenantInterceptor } from './tenant';

function setup(slug: string | null) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([tenantInterceptor])), provideHttpClientTesting(), { provide: TENANT_SLUG, useValue: slug }],
  });
  return { http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController) };
}

describe('tenant', () => {
  it('slugFromHost', () => {
    expect(slugFromHost('may-xanh.localhost')).toBe('may-xanh');
    expect(slugFromHost('MAY-XANH.localhost')).toBe('may-xanh');
    expect(slugFromHost('hai-dang.cinema.example.com')).toBe('hai-dang');
    for (const h of ['localhost', '127.0.0.1', 'a.b.localhost', 'admin.localhost', 'ab.localhost', '-x-.localhost', 'www.example.com'])
      expect(slugFromHost(h)).toBeNull();
  });

  it('slugFromHost: tên miền của cụm k3d', () => {
    expect(slugFromHost('may-xanh.cinema.localhost')).toBe('may-xanh');
    for (const h of ['admin.cinema.localhost', 'platform.cinema.localhost', 'pay.cinema.localhost', 'a.b.localhost']) expect(slugFromHost(h)).toBeNull();
  });

  it('slugFromHost: máy mình, tên ba nhãn đuôi .localhost lấy nhãn đầu', () => {
    expect(slugFromHost('abc.b.localhost')).toBe('abc');
  });

  it('gắn X-Tenant cho lời gọi công khai', () => {
    const { http, ctrl } = setup('may-xanh');
    http.get('/api/v1/core/public/cinemas').subscribe();
    expect(ctrl.expectOne('/api/v1/core/public/cinemas').request.headers.get('X-Tenant')).toBe('may-xanh');
  });

  it('không gắn khi có Authorization', () => {
    const { http, ctrl } = setup('may-xanh');
    http.get('/api/v1/core/admin/cinemas', { headers: new HttpHeaders({ Authorization: 'Bearer x' }) }).subscribe();
    expect(ctrl.expectOne('/api/v1/core/admin/cinemas').request.headers.has('X-Tenant')).toBe(false);
  });

  it('không gắn khi slug null', () => {
    const { http, ctrl } = setup(null);
    http.get('/api/v1/core/public/cinemas').subscribe();
    expect(ctrl.expectOne('/api/v1/core/public/cinemas').request.headers.has('X-Tenant')).toBe(false);
  });

  it('không gắn ngoài /api/v1/', () => {
    const { http, ctrl } = setup('may-xanh');
    http.get('/assets/x.json').subscribe();
    expect(ctrl.expectOne('/assets/x.json').request.headers.has('X-Tenant')).toBe(false);
  });
});
