import { Location } from '@angular/common';
import { inject } from '@angular/core';
import { NavigationError, Router } from '@angular/router';
import { isChunkLoadError, ToastService } from '@cinema/ui';
import { REDIRECT } from '../shared/redirect';

const KEY = 'cb-reload';
const AGAIN_AFTER = 60_000;
const PROBE_TIMEOUT = 5_000;

/** Không tải được mã của màn, thường do vừa thay bản: tải lại trang đúng địa chỉ; không được thì báo. */
export function pageLoadFailed(e: NavigationError): void {
  if (!isChunkLoadError(e.error)) return;
  const router = inject(Router);
  const location = inject(Location);
  // Chuyển trang giữ nguyên địa chỉ (màn tạm ngưng…): tải lại chỗ khách đang đứng, không phải màn đích.
  const url = router.currentNavigation()?.extras.skipLocationChange ? location.path() || '/' : e.url;
  void reloadOrTell(url, router, inject(REDIRECT), inject(ToastService));
}

async function reloadOrTell(url: string, router: Router, redirect: (url: string) => void, toast: ToastService): Promise<void> {
  const page = () => router.url.split('?')[0];
  const shown = page();
  const failed = router.currentNavigation()?.id;
  const can = navigator.onLine && !reloadedRecently(url) && (await reachable());
  // Trong lúc chờ khách đã sang, hoặc đang sang màn khác thì thôi.
  const next = router.currentNavigation()?.id ?? failed;
  if (page() !== shown || next !== failed) return;
  if (can && markReload(url)) return redirect(url);
  toast.show({
    tone: 'warning',
    message: 'Chưa mở được trang này. Bạn kiểm tra mạng rồi bấm lại, hoặc tải lại trang nhé.',
    // Chưa có màn nào hiện thì đây là thứ duy nhất trên trang.
    duration: router.navigated ? undefined : 0,
  });
}

/** Sóng yếu vẫn báo onLine: tải lại lúc này sẽ ra trang lỗi của trình duyệt. */
async function reachable(): Promise<boolean> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), PROBE_TIMEOUT);
  try {
    return (await fetch('/', { method: 'HEAD', cache: 'no-store', signal: abort.signal })).ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** true cả khi không có chỗ nhớ: tự tải lại lúc đó sẽ lặp mãi. */
function reloadedRecently(url: string): boolean {
  try {
    const last = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as { url: string; at: number } | null;
    return last?.url === url && Date.now() - last.at < AGAIN_AFTER;
  } catch {
    return true;
  }
}

function markReload(url: string): boolean {
  if (reloadedRecently(url)) return false;
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ url, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}
