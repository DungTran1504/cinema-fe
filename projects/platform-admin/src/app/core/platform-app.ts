import { InjectionToken } from '@angular/core';
import { internalPath, StaffApp } from '@cinema/staff';
import { PLATFORM_NAME } from '@cinema/ui';

export const PLATFORM_APP: StaffApp = {
  storageKey: 'cb-platform-refresh',
  refuse: (user) => (user.tenantId === null ? null : 'Tài khoản này là của một rạp. Bạn đăng nhập ở trang quản trị rạp nhé.'),
  landing: (tiep) => internalPath(tiep) ?? '/rap',
  loginSub: 'Dành cho chủ nền tảng.',
  loginAbout: `Tạo rạp, theo dõi và khóa rạp trên ${PLATFORM_NAME}.`,
  loginHomes: [],
};

/** platform.x.vn ⇒ https://grafana.x.vn; máy mình thì không có. */
export function grafanaUrl(hostname: string): string | null {
  const domain = /^platform\.(.+\..+)$/.exec(hostname)?.[1];
  return domain && !domain.endsWith('.localhost') ? `https://grafana.${domain}` : null;
}

export const GRAFANA_URL = new InjectionToken<string | null>('GRAFANA_URL', {
  providedIn: 'root',
  factory: () => grafanaUrl(location.hostname),
});
