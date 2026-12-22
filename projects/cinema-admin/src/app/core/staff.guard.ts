import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { StaffRole } from '@cinema/api-client';
import { RapStore } from './rap.store';
import { SessionStore } from './session.store';

export const SELLERS: StaffRole[] = ['CASHIER', 'CINEMA_MANAGER', 'TENANT_OWNER'];
export const CHECKERS: StaffRole[] = ['TICKET_CHECKER', 'CINEMA_MANAGER', 'TENANT_OWNER'];

/** Chủ rạp, quản lý cụm tạm về quầy tới khi có Tổng quan. */
export function homeOf(roles: StaffRole[]): string {
  return !roles.some((r) => SELLERS.includes(r)) && roles.includes('TICKET_CHECKER') ? '/soat-ve' : '/quay';
}

/** `tiep` lấy từ địa chỉ: chỉ nhận đường dẫn trong trang (trình duyệt coi "\" là "/" và bỏ qua ký tự điều khiển). */
export function internalPath(v: unknown): string | null {
  return typeof v === 'string' && /^\/(?!\/)[^\\\p{Cc}]*$/u.test(v) && !/^\/dang-nhap\b/.test(v) ? v : null;
}

/** Route có `data.roles` thì kiểm vai trò; không có thì chuyển về màn theo vai trò. */
export const staffGuard: CanActivateFn = async (route, state) => {
  const [session, rap, router] = [inject(SessionStore), inject(RapStore), inject(Router)];
  const roles = route.data['roles'] as StaffRole[] | undefined;
  const queryParams = roles ? { tiep: state.url } : {};
  // Giữ nguyên địa chỉ đang mở để tải lại là thử lại.
  const blocked = (path: string) => new RedirectCommand(router.createUrlTree([path], { queryParams }), { skipLocationChange: true });

  const st = await session.ensure();
  if (st === 'error') return blocked('/mat-mang');
  const user = session.user();
  if (st !== 'in' || !user) return router.createUrlTree(['/dang-nhap'], { queryParams });
  if (!roles) return router.parseUrl(homeOf(user.roles));
  if (!user.roles.some((r) => roles.includes(r))) return blocked('/khong-co-quyen');
  try {
    await rap.load();
  } catch {
    return blocked('/mat-mang');
  }
  return true;
};
