import { routes } from './app.routes';
import { tenantGuard } from './core/tenant.guard';

describe('routes', () => {
  it('/_ds không qua guard, nhóm rạp có tenantGuard', () => {
    const ds = routes.find((r) => r.path === '_ds')!;
    expect(ds.canActivate).toBeUndefined();
    expect(ds.canActivateChild).toBeUndefined();
    const group = routes.find((r) => r.path === '' && r.children)!;
    expect(group.canActivateChild).toContain(tenantGuard);
    const paths = group.children!.map((r) => r.path);
    expect(paths).toEqual(expect.arrayContaining(['', 'phim/:id', 'suat/:id/chon-ghe', 'suat/:id/thanh-toan', 'tra-cuu', '**']));
    for (const p of ['khong-tim-thay-rap', 'rap-tam-ngung']) expect(routes.find((r) => r.path === p)).toBeDefined();
  });
});
