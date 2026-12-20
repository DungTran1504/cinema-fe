import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { TenantStore } from './tenant.store';

/** Rạp không tồn tại / tạm ngưng thì hiện trang tương ứng nhưng giữ nguyên địa chỉ. Lỗi mạng: màn tự báo + Thử lại. */
export const tenantGuard: CanActivateFn = async () => {
  const router = inject(Router);
  const st = await inject(TenantStore).ensure();
  if (st === 'notfound' || st === 'locked') {
    router.navigate([st === 'notfound' ? '/khong-tim-thay-rap' : '/rap-tam-ngung'], { skipLocationChange: true });
    return false;
  }
  return true;
};
