import { StaffApp } from '@cinema/staff';
import { PLATFORM_NAME } from '@cinema/ui';
import { landing } from '../shell/nav';

export const CINEMA_APP: StaffApp = {
  storageKey: 'cb-admin-refresh',
  refuse: (user) => (user.tenantId === null ? 'Tài khoản này không thuộc rạp nào. Bạn đăng nhập ở trang quản trị nền tảng nhé.' : null),
  landing,
  loginSub: 'Một tài khoản cho chủ rạp, quản lý, thu ngân và soát vé.',
  loginAbout: `Trang quản trị dùng chung cho mọi rạp trên ${PLATFORM_NAME}.`,
  loginHomes: [
    { icon: 'layout-dashboard', role: 'Chủ rạp, Quản lý cụm', home: 'Tổng quan' },
    { icon: 'store', role: 'Thu ngân', home: 'Bán tại quầy' },
    { icon: 'scan-line', role: 'Soát vé', home: 'Soát vé' },
  ],
};
