import { InjectionToken } from '@angular/core';
import { StaffRole, StaffUser } from '@cinema/api-client';
import { IconName } from '@cinema/ui';

/** Phần riêng của từng trang quản trị mà phiên và màn Đăng nhập cần biết. */
export interface StaffApp {
  /** Khóa storage của refresh token, cũng là tên khóa giữa các tab. */
  storageKey: string;
  /** Lý do không cho tài khoản này vào app; phiên vừa tạo bị thu hồi ngay. */
  refuse(user: StaffUser): string | null;
  /** Nơi tới sau khi đăng nhập hoặc đổi mật khẩu; `tiep` lấy từ địa chỉ nên chưa tin được. */
  landing(tiep: unknown, roles: StaffRole[]): string;
  loginSub: string;
  /** Câu ở cột trái của màn Đăng nhập và Đổi mật khẩu. */
  loginAbout: string;
  /** Danh sách vai trò ở màn Đăng nhập; trống thì không có khung đó. */
  loginHomes: { icon: IconName; role: string; home: string }[];
}

export const STAFF_APP = new InjectionToken<StaffApp>('STAFF_APP');
