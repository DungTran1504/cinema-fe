import { StaffRole } from '@cinema/api-client';
import { internalPath } from './internal-path';
import { StaffApp } from './staff-app';

export const KEY = 'cb-test-refresh';

const HOMES: Partial<Record<StaffRole, string>> = { TENANT_OWNER: '/tong-quan', CASHIER: '/quay' };

/** App giả cho spec của thư viện: chỉ `/nhan-vien` là màn không vào được, còn lại đủ để thấy vai trò nào về màn nào. */
export const TEST_APP: StaffApp = {
  storageKey: KEY,
  refuse: (u) => (u.tenantId === null ? 'Tài khoản này không thuộc rạp nào. Bạn đăng nhập ở trang quản trị nền tảng nhé.' : null),
  landing: (tiep, roles) => {
    const path = internalPath(tiep);
    return path && path !== '/nhan-vien' ? path : (HOMES[roles[0]] ?? '/soat-ve');
  },
  loginSub: 'Một tài khoản cho chủ rạp, quản lý, thu ngân và soát vé.',
  loginAbout: 'Trang quản trị giả để thử.',
  loginHomes: [
    { icon: 'store', role: 'Thu ngân', home: 'Bán tại quầy' },
    { icon: 'scan-line', role: 'Soát vé', home: 'Soát vé' },
  ],
};
