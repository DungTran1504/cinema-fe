import { inject } from '@angular/core';
import { CanActivateChildFn, RedirectCommand, Router } from '@angular/router';
import { SessionStore } from '@cinema/staff';

/** Đặt một lần ở khung, chạy lại mỗi lần đổi trang con. */
export const platformGuard: CanActivateChildFn = async (_route, state) => {
  const [session, router] = [inject(SessionStore), inject(Router)];
  const to = (path: string) => router.createUrlTree([path], { queryParams: { tiep: state.url } });
  const st = await session.ensure();
  // Giữ nguyên địa chỉ đang mở để tải lại là thử lại.
  if (st === 'error') return new RedirectCommand(to('/mat-mang'), { skipLocationChange: true });
  if (st !== 'in') return to('/dang-nhap');
  return !session.mustChange() || to('/doi-mat-khau');
};
