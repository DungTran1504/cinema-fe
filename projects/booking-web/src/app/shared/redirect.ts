import { InjectionToken } from '@angular/core';

/** Chuyển hẳn sang trang khác (cổng thanh toán); test thay bằng hàm giả. */
export const REDIRECT = new InjectionToken<(url: string) => void>('REDIRECT', {
  providedIn: 'root',
  factory: () => (url: string) => location.assign(url),
});
