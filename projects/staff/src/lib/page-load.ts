import { inject } from '@angular/core';
import { NavigationError, RedirectCommand, Router } from '@angular/router';
import { ToastService } from '@cinema/ui';

/** Lỗi import() của Chrome, Firefox, Safari. */
const LOAD_FAILED = /dynamically imported module|importing a module script/i;

/** Không tải được mã của màn: đang ở một màn thì ở lại và báo; mới mở trang, vừa đăng nhập hoặc vừa đổi mật khẩu thì hiện trang mất mạng. */
export function pageLoadFailed(e: NavigationError): RedirectCommand | void {
  if (!LOAD_FAILED.test(String(e.error))) return;
  const router = inject(Router);
  if (/^\/((dang-nhap|doi-mat-khau)\b|$)/.test(router.url))
    return new RedirectCommand(router.createUrlTree(['/mat-mang'], { queryParams: { tiep: e.url } }), { skipLocationChange: true });
  inject(ToastService).show({ tone: 'warning', message: 'Chưa mở được trang này. Bạn kiểm tra mạng rồi bấm lại, hoặc tải lại trang nhé.' });
}
