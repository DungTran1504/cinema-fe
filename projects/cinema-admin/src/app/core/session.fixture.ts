import { HttpTestingController } from '@angular/common/http/testing';
import { StaffRole, StaffUser, TokenResponse } from '@cinema/api-client';

/** Dữ liệu và URL dùng chung cho spec phiên đăng nhập. */
export const AUTH = '/api/v1/core/auth';
export const KEY = 'cb-admin-refresh';
export const PASSWORD_URL = '/api/v1/core/me/password';
export const TENANT_URL = '/api/v1/core/public/tenant';
export const CINEMAS_URL = '/api/v1/core/admin/cinemas';
export const TENANT = { name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: '#2f80ed' };
export const CINEMAS = [
  { id: 'c1', name: 'Mây Xanh Quận 1', address: null, openingHours: null, roomCount: 5 },
  { id: 'c2', name: 'Mây Xanh Thủ Đức', address: null, openingHours: null, roomCount: 3 },
];
export const REFUSED = [{ code: 'REFRESH_INVALID', message: 'Phiên đăng nhập đã hết hạn', details: {} }, { status: 401, statusText: 'Unauthorized' }] as const;

export function staffUser(over: Partial<StaffUser> = {}): StaffUser {
  return { id: 'u1', email: 'thu-ngan@example.com', name: 'Thu ngân', roles: ['CASHIER'], tenantId: 't1', cinemaIds: ['c1', 'c2'], ...over };
}

/** Người đang dùng mật khẩu tạm. */
export const TEMP: Partial<StaffUser> = { roles: [], mustChangePassword: true };

/** tokens(2) ⇒ access A2, refresh R2. */
export function tokens(n: number, over: Partial<StaffUser> = {}): TokenResponse {
  return { accessToken: `A${n}`, refreshToken: `R${n}`, expiresIn: 900, user: staffUser(over) };
}

export const settle = () => new Promise((r) => setTimeout(r));

/** Trả lời lần làm mới lúc mở trang + hai lời gọi của RapStore. */
export async function flushStart(ctrl: HttpTestingController, roles: StaffRole[], over: Partial<StaffUser> = {}): Promise<void> {
  await settle();
  ctrl.expectOne(`${AUTH}/refresh`).flush(tokens(2, { roles, ...over }));
  await settle();
}

export async function flushRap(ctrl: HttpTestingController): Promise<void> {
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush(CINEMAS);
  await settle();
}
