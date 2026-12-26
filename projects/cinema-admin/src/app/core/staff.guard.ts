import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { StaffRole } from '@cinema/api-client';
import { RapStore } from './rap.store';
import { SessionStore } from './session.store';

export const OWNERS: StaffRole[] = ['TENANT_OWNER'];
export const MANAGERS: StaffRole[] = ['TENANT_OWNER', 'CINEMA_MANAGER'];
export const SELLERS: StaffRole[] = ['CASHIER', 'CINEMA_MANAGER', 'TENANT_OWNER'];
export const CHECKERS: StaffRole[] = ['TICKET_CHECKER', 'CINEMA_MANAGER', 'TENANT_OWNER'];

const ROLE_NAMES: [StaffRole, string][] = [
  ['TENANT_OWNER', 'Chủ rạp'],
  ['CINEMA_MANAGER', 'Quản lý cụm'],
  ['CASHIER', 'Thu ngân'],
];

/** Tên vai trò cao nhất. */
export function roleName(roles: StaffRole[]): string {
  return ROLE_NAMES.find(([r]) => roles.includes(r))?.[1] ?? '';
}

export function hasRole(roles: StaffRole[] | undefined, allowed: StaffRole[]): boolean {
  return !!roles?.some((r) => allowed.includes(r));
}

/** Màn đầu tiên theo vai trò. */
export function homeOf(roles: StaffRole[]): string {
  if (hasRole(roles, MANAGERS)) return '/tong-quan';
  return roles.includes('CASHIER') ? '/quay' : '/soat-ve';
}

/** `tiep` lấy từ địa chỉ: chỉ nhận đường dẫn trong trang (trình duyệt coi "\" là "/" và bỏ qua ký tự điều khiển). */
export function internalPath(v: unknown): string | null {
  return typeof v === 'string' && /^\/(?!\/)[^\\\p{Cc}]*$/u.test(v) && !/^\/(dang-nhap|doi-mat-khau)\b/.test(v) ? v : null;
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
  if (session.mustChange()) return router.createUrlTree(['/doi-mat-khau'], { queryParams });
  if (!roles) return router.parseUrl(homeOf(user.roles));
  if (!hasRole(user.roles, roles)) return blocked('/khong-co-quyen');
  try {
    await rap.load();
  } catch {
    return blocked('/mat-mang');
  }
  return true;
};

/** Đổi mật khẩu: chỉ cần đã đăng nhập, không tải rạp. Bị chặn thì mang theo `tiep` đang có, vì không quay lại màn này được. */
export const passwordGuard: CanActivateFn = async (route) => {
  const [session, router] = [inject(SessionStore), inject(Router)];
  const to = (path: string) => router.createUrlTree([path], { queryParams: { tiep: internalPath(route.queryParams['tiep']) } });
  const st = await session.ensure();
  if (st === 'error') return new RedirectCommand(to('/mat-mang'), { skipLocationChange: true });
  return st === 'in' || to('/dang-nhap');
};
