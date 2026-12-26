import { IssuedStaff, StaffMember } from '@cinema/api-client';

export const STAFF_URL = '/api/v1/core/admin/staff';

export function member(over: Partial<StaffMember> = {}): StaffMember {
  return {
    id: 's1', email: 'ngocanh@example.com', name: 'Ngọc Anh', roles: ['CASHIER'], cinemaIds: ['c1'], active: true,
    mustChangePassword: false, tempPasswordExpiresAt: null, lastSeenAt: '2026-12-12T11:40:00Z', ...over,
  };
}

/** Chính người đang đăng nhập (id của `staffUser`). */
export const OWNER = member({ id: 'u1', email: 'ha.lam@example.com', name: 'Lâm Hà', roles: ['TENANT_OWNER'], cinemaIds: [], lastSeenAt: '2026-12-12T12:10:00Z' });
export const VIET = member({ id: 's2', email: 'viet.tran@example.com', name: 'Trần Quốc Việt', roles: ['CINEMA_MANAGER'] });
export const ANH = member();
export const HAI = member({ id: 's5', email: 'hai.truong@example.com', name: 'Trương Hải', roles: ['TICKET_CHECKER'], lastSeenAt: '2026-12-11T10:05:00Z' });
/** Vừa được mời, mật khẩu tạm còn 31 giờ so với 19:12 ngày 12/12. */
export const DUYEN = member({
  id: 's6', email: 'duyen.le@example.com', name: 'Lê Duyên', roles: ['TICKET_CHECKER'], cinemaIds: ['c2'],
  mustChangePassword: true, tempPasswordExpiresAt: '2026-12-13T19:12:00Z', lastSeenAt: null,
});

export const SECRET = 'Kx7mPq2RtW';
export const issued = (m: StaffMember, tempPassword: string | null = SECRET): IssuedStaff => ({ ...m, tempPassword });
