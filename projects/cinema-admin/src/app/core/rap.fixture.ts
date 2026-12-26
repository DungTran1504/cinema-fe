import { HttpTestingController } from '@angular/common/http/testing';
import { settle } from '@cinema/staff/testing';

/** Khóa đang nằm trên máy người dùng: viết thẳng ra để đổi tên là thấy ngay. */
export const KEY = 'cb-admin-refresh';
export const TENANT_URL = '/api/v1/core/public/tenant';
export const CINEMAS_URL = '/api/v1/core/admin/cinemas';
export const TENANT = { name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: '#2f80ed' };
export const CINEMAS = [
  { id: 'c1', name: 'Mây Xanh Quận 1', address: null, openingHours: null, roomCount: 5 },
  { id: 'c2', name: 'Mây Xanh Thủ Đức', address: null, openingHours: null, roomCount: 3 },
];

/** Trả lời hai lời gọi của RapStore. */
export async function flushRap(ctrl: HttpTestingController): Promise<void> {
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush(CINEMAS);
  await settle();
}
