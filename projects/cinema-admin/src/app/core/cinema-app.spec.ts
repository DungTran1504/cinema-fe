import { STAFF_APP } from '@cinema/staff';
import { staffUser } from '@cinema/staff/testing';
import { appConfig } from '../app.config';
import { landing } from '../shell/nav';
import { CINEMA_APP } from './cinema-app';

describe('CINEMA_APP', () => {
  it('app.config khai phần riêng của trang quản trị rạp', () => {
    // test-providers.ts đã khai sẵn cho mọi spec nên thiếu ở app.config thì chỉ chỗ này biết
    expect(appConfig.providers).toContainEqual({ provide: STAFF_APP, useValue: CINEMA_APP });
  });

  it('giữ khóa storage đang nằm trên máy người dùng', () => {
    expect(CINEMA_APP.storageKey).toBe('cb-admin-refresh');
  });

  it('chỉ từ chối tài khoản không thuộc rạp nào', () => {
    expect(CINEMA_APP.refuse(staffUser())).toBeNull();
    expect(CINEMA_APP.refuse(staffUser({ tenantId: null, roles: ['PLATFORM_ADMIN'] }))).toBe('Tài khoản này không thuộc rạp nào. Bạn đăng nhập ở trang quản trị nền tảng nhé.');
  });

  it('màn Đăng nhập: chữ và danh sách vai trò; đăng nhập xong vào màn theo vai trò', () => {
    expect(CINEMA_APP.loginSub).toBe('Một tài khoản cho chủ rạp, quản lý, thu ngân và soát vé.');
    expect(CINEMA_APP.loginAbout).toBe('Trang quản trị dùng chung cho mọi rạp trên «Tên nền tảng».');
    expect(CINEMA_APP.loginHomes.map((h) => [h.icon, h.role, h.home])).toEqual([
      ['layout-dashboard', 'Chủ rạp, Quản lý cụm', 'Tổng quan'],
      ['store', 'Thu ngân', 'Bán tại quầy'],
      ['scan-line', 'Soát vé', 'Soát vé'],
    ]);
    expect(CINEMA_APP.landing).toBe(landing);
  });
});
