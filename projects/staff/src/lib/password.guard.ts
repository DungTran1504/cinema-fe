import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { internalPath } from './internal-path';
import { SessionStore } from './session.store';

/** Đổi mật khẩu: chỉ cần đã đăng nhập, không tải dữ liệu gì thêm. Bị chặn thì mang theo `tiep` đang có, vì không quay lại màn này được. */
export const passwordGuard: CanActivateFn = async (route) => {
  const [session, router] = [inject(SessionStore), inject(Router)];
  const to = (path: string) => router.createUrlTree([path], { queryParams: { tiep: internalPath(route.queryParams['tiep']) } });
  const st = await session.ensure();
  if (st === 'error') return new RedirectCommand(to('/mat-mang'), { skipLocationChange: true });
  return st === 'in' || to('/dang-nhap');
};
