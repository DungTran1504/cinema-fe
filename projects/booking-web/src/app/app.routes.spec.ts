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

  it('route đơn hàng (trang tạm của bước sau)', () => {
    const group = routes.find((r) => r.path === '' && r.children)!;
    const child = (p: string) => group.children!.find((r) => r.path === p)!;
    expect(child('don/:id/that-bai').data).toEqual({ kind: 'todo', title: 'Thanh toán không thành công', step: '4c' });
  });
});
