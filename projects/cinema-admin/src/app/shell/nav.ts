import { StaffRole } from '@cinema/api-client';
import { internalPath } from '@cinema/staff';
import { IconName } from '@cinema/ui';
import { CHECKERS, hasRole, homeOf, MANAGERS, OWNERS, SELLERS } from '../core/staff.guard';

export interface NavItem {
  path: string;
  label: string;
  icon: IconName;
  /** Nhãn nhóm; các mục cùng nhóm đứng liền nhau. */
  group?: string;
  roles: StaffRole[];
}

/** Theo thứ tự của d4-Nav. */
export const NAV: NavItem[] = [
  { path: '/tong-quan', label: 'Tổng quan', icon: 'layout-dashboard', roles: MANAGERS },
  { path: '/lich-chieu', label: 'Lịch chiếu', icon: 'calendar-clock', roles: MANAGERS },
  { path: '/phim', label: 'Phim', icon: 'film', roles: MANAGERS },
  { path: '/cum-rap', label: 'Cụm rạp & Phòng chiếu', icon: 'building-2', roles: MANAGERS },
  { path: '/bang-gia', label: 'Bảng giá', icon: 'tag', roles: MANAGERS },
  { path: '/don-hang', label: 'Đơn hàng', icon: 'receipt', roles: SELLERS },
  { path: '/quay', label: 'Bán tại quầy', icon: 'store', group: 'Tại rạp', roles: SELLERS },
  { path: '/soat-ve', label: 'Soát vé', icon: 'scan-line', group: 'Tại rạp', roles: CHECKERS },
  { path: '/nhan-vien', label: 'Nhân viên', icon: 'users', group: 'Quản lý', roles: OWNERS },
  { path: '/cai-dat', label: 'Cài đặt rạp', icon: 'settings', group: 'Quản lý', roles: OWNERS },
];

/** Nơi tới sau khi đăng nhập hoặc đổi mật khẩu: `tiep` nếu vai trò này vào được, không thì màn đầu tiên theo vai trò. */
export function landing(tiep: unknown, roles: StaffRole[]): string {
  const path = internalPath(tiep);
  const at = path?.split(/[?#]/)[0] ?? '';
  const item = NAV.find((it) => at === it.path || at.startsWith(`${it.path}/`));
  return path && (!item || hasRole(roles, item.roles)) ? path : homeOf(roles);
}

export function navFor(roles: StaffRole[]): NavItem[] {
  return NAV.filter((it) => hasRole(roles, it.roles));
}
