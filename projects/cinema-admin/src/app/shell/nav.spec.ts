import { Routes } from '@angular/router';
import { StaffRole } from '@cinema/api-client';
import { routes } from '../app.routes';
import { landing, NAV } from './nav';

const withRoles = (list: Routes, base = ''): { path: string; roles: StaffRole[] }[] =>
  list.flatMap((r) => [
    ...(r.data?.['roles'] ? [{ path: `${base}/${r.path}`, roles: r.data['roles'] as StaffRole[] }] : []),
    ...withRoles(r.children ?? [], r.path ? `${base}/${r.path}` : base),
  ]);

describe('landing', () => {
  it('vào `tiep` khi vai trò được vào, kể cả trang con và địa chỉ có bộ lọc', () => {
    expect(['/quay?suat=s1', '/don-hang?tt=dang-hoan', '/don-hang'].map((p) => landing(p, ['CASHIER']))).toEqual(['/quay?suat=s1', '/don-hang?tt=dang-hoan', '/don-hang']);
    expect(landing('/phim/moi', ['CINEMA_MANAGER'])).toBe('/phim/moi');
    expect(landing('/cum-rap/phong/r1', ['TENANT_OWNER'])).toBe('/cum-rap/phong/r1');
  });

  it('vai trò không vào được, địa chỉ lạ hoặc trống: về màn theo vai trò', () => {
    expect(['/nhan-vien', '/phim/moi', '/bang-gia', '/soat-ve', 'https://x.y', undefined].map((p) => landing(p, ['CASHIER']))).toEqual(Array(6).fill('/quay'));
    expect(['/quay', '/don-hang?don=1', '/cai-dat'].map((p) => landing(p, ['TICKET_CHECKER']))).toEqual(Array(3).fill('/soat-ve'));
    expect(landing('/cai-dat', ['CINEMA_MANAGER'])).toBe('/tong-quan');
  });

  it('menu và route nói cùng một điều về vai trò', () => {
    for (const { path, roles } of withRoles(routes)) {
      const item = NAV.find((it) => path === it.path || path.startsWith(`${it.path}/`));
      expect([path, item?.roles]).toEqual([path, roles]);
    }
  });
});
