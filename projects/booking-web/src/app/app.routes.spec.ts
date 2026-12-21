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

  it('màn 4 Thông tin & thanh toán', async () => {
    const group = routes.find((r) => r.path === '' && r.children)!;
    const r = group.children!.find((c) => c.path === 'suat/:id/thanh-toan')!;
    const { CheckoutPage } = await import('./pages/checkout/checkout.page');
    expect(await r.loadComponent!()).toBe(CheckoutPage);
  });

  it('màn 5 Đang xác nhận', async () => {
    const group = routes.find((r) => r.path === '' && r.children)!;
    const r = group.children!.find((c) => c.path === 'don/:id/xac-nhan')!;
    const { ConfirmPage } = await import('./pages/confirm/confirm.page');
    expect(await r.loadComponent!()).toBe(ConfirmPage);
  });

  it('màn 6 Vé điện tử', async () => {
    const group = routes.find((r) => r.path === '' && r.children)!;
    const r = group.children!.find((c) => c.path === 'don/:id/ve')!;
    const { TicketPage } = await import('./pages/ticket/ticket.page');
    expect(await r.loadComponent!()).toBe(TicketPage);
  });

  it('màn 7 Thanh toán thất bại', async () => {
    const group = routes.find((r) => r.path === '' && r.children)!;
    const r = group.children!.find((c) => c.path === 'don/:id/that-bai')!;
    const { FailedPage } = await import('./pages/failed/failed.page');
    expect(await r.loadComponent!()).toBe(FailedPage);
  });

  it('màn 10 ngoài guard, đúng kind', async () => {
    const { SpecialPage } = await import('./pages/special/special.page');
    for (const [path, kind] of [['khong-tim-thay-rap', 'notfound'], ['rap-tam-ngung', 'paused']] as const) {
      const r = routes.find((x) => x.path === path)!;
      expect(await r.loadComponent!()).toBe(SpecialPage);
      expect(r.data).toEqual({ kind });
    }
  });

  it('chỉ 4 route mua vé có data.sales', () => {
    const group = routes.find((r) => r.path === '' && r.children)!;
    const sales = group.children!.filter((r) => r.data?.['sales'] === true).map((r) => r.path);
    expect(sales).toEqual(['', 'phim/:id', 'suat/:id/chon-ghe', 'suat/:id/thanh-toan']);
    for (const p of ['tra-cuu', 'don/:id/ve', 'don/:id/xac-nhan', 'don/:id/that-bai']) expect(group.children!.find((r) => r.path === p)!.data?.['sales']).toBeUndefined();
  });

  it('màn 9 Tra cứu vé; không còn route trang tạm', async () => {
    const group = routes.find((r) => r.path === '' && r.children)!;
    const r = group.children!.find((c) => c.path === 'tra-cuu')!;
    const { LookupPage } = await import('./pages/lookup/lookup.page');
    expect(await r.loadComponent!()).toBe(LookupPage);
    expect(group.children!.filter((c) => c.data?.['kind'] === 'todo')).toEqual([]);
  });
});
