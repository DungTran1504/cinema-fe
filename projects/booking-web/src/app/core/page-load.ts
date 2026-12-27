import { inject } from '@angular/core';
import { NavigationError } from '@angular/router';
import { isChunkLoadError, ToastService } from '@cinema/ui';
import { REDIRECT } from '../shared/redirect';

const KEY = 'cb-reload';
const AGAIN_AFTER = 60_000;

/** Không tải được mã của màn, thường do vừa thay bản: tải lại trang đúng địa chỉ đó; không được thì báo. */
export function pageLoadFailed(e: NavigationError): void {
  if (!isChunkLoadError(e.error)) return;
  if (navigator.onLine && markReload(e.url)) return inject(REDIRECT)(e.url);
  inject(ToastService).show({ tone: 'warning', message: 'Chưa mở được trang này. Bạn kiểm tra mạng rồi bấm lại, hoặc tải lại trang nhé.' });
}

/** false: vừa tải lại địa chỉ này, hoặc không có chỗ nhớ (tự tải lại sẽ lặp mãi). */
function markReload(url: string): boolean {
  try {
    const last = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { url: string; at: number } | null;
    if (last?.url === url && Date.now() - last.at < AGAIN_AFTER) return false;
    sessionStorage.setItem(KEY, JSON.stringify({ url, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}
