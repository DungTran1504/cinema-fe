import { PlatformOverview, PlatformTenant, PlatformTenantDetail, StaffMember, StaffUser } from '@cinema/api-client';

/** Khóa đang nằm trên máy người dùng: viết thẳng ra để đổi tên là thấy ngay. */
export const KEY = 'cb-platform-refresh';
export const OVERVIEW_URL = '/api/v1/core/platform/overview';
/** Chủ nền tảng: không thuộc rạp nào. */
export const PLATFORM_USER: Partial<StaffUser> = { id: 'p1', email: 'nen-tang@example.com', name: 'Minh Khoa', roles: ['PLATFORM_ADMIN'], tenantId: null, cinemaIds: [] };

export function tenant(over: Partial<PlatformTenant> = {}): PlatformTenant {
  return {
    id: 't1', name: 'Rạp Mây Xanh', slug: 'may-xanh', status: 'ACTIVE', logoUrl: null, brandColor: '#2f80ed',
    cinemaCount: 2, ticketsThisMonth: 12_480, createdAt: '2026-11-02T03:00:00Z', ...over,
  };
}

/** Mọi thứ bình thường, nút vặn sự cố đang tắt hẳn. */
export function overview(over: Partial<PlatformOverview> = {}): PlatformOverview {
  return {
    tenants: [tenant()],
    previousTickets: 17_376,
    payments: { failed: 27, total: 3_412 },
    services: { booking: true, payments: true },
    stuck: { refunds: 0, pendingOrders: 0, doubleSold: 0, missingTickets: 0 },
    chaos: null,
    asOf: '2026-12-26T05:00:00Z',
    ...over,
  };
}

/** Chủ rạp vừa tạo, chưa đăng nhập lần nào. */
export function owner(over: Partial<StaffMember> = {}): StaffMember {
  return {
    id: 'o1', email: 'chu-rap@sen-hong.example.com', name: 'Trần Sen', roles: ['TENANT_OWNER'], cinemaIds: [], active: true,
    mustChangePassword: true, tempPasswordExpiresAt: '2026-12-28T05:00:00Z', lastSeenAt: null, ...over,
  };
}

export function tenantDetail(over: Partial<PlatformTenantDetail> = {}): PlatformTenantDetail {
  return {
    tenant: tenant(), owners: [owner()], cinemas: [], rooms: 0, seats: 0, accounts: 1,
    revenueThisMonth: 0, merchantCode: 'MSENHONG1', webhooks: null, ...over,
  };
}
