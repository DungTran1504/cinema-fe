import { HttpTestingController } from '@angular/common/http/testing';
import { StaffRole, StaffUser, TokenResponse } from '@cinema/api-client';

/** Dữ liệu và URL dùng chung cho spec phiên đăng nhập. */
export const AUTH = '/api/v1/core/auth';
export const PASSWORD_URL = '/api/v1/core/me/password';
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

/** Trả lời lần làm mới lúc mở trang. */
export async function flushStart(ctrl: HttpTestingController, roles: StaffRole[], over: Partial<StaffUser> = {}): Promise<void> {
  await settle();
  ctrl.expectOne(`${AUTH}/refresh`).flush(tokens(2, { roles, ...over }));
  await settle();
}
