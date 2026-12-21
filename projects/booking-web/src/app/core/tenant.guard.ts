import { inject } from '@angular/core';
import { CanActivateChildFn, Router } from '@angular/router';
import { TenantStore } from './tenant.store';

/** Rạp không tồn tại / tạm ngưng / tắt bán online (route mua vé) thì hiện trang tương ứng nhưng giữ nguyên địa chỉ. Lỗi mạng: màn tự báo + Thử lại. */
export const tenantGuard: CanActivateChildFn = async (childRoute) => {
  const router = inject(Router);
  const store = inject(TenantStore);
  const st = await store.ensure();
  if (st === 'notfound' || st === 'locked') {
    router.navigate([st === 'notfound' ? '/khong-tim-thay-rap' : '/rap-tam-ngung'], { skipLocationChange: true });
    return false;
  }
  if (st === 'ready' && childRoute.data['sales'] && !store.onlineSales()) {
    void store.showPaused();
    return false;
  }
  return true;
};
