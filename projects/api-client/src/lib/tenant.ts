import { HttpInterceptorFn } from '@angular/common/http';
import { inject, InjectionToken } from '@angular/core';

const SLUG = /^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/;
const RESERVED = new Set(['admin', 'platform', 'pay', 'api', 'ws', 'www', 'grafana', 'mail']);

/** Slug rạp từ tên miền: "may-xanh.localhost" hoặc "may-xanh.<domain>"; không hợp lệ ⇒ null. */
export function slugFromHost(hostname: string): string | null {
  const parts = hostname.toLowerCase().split('.');
  const isLocal = parts.length === 2 && parts[1] === 'localhost';
  if (!isLocal && (parts.length < 3 || parts[parts.length - 1] === 'localhost')) return null;
  if (parts.every((p) => /^\d+$/.test(p))) return null;
  const slug = parts[0];
  return SLUG.test(slug) && !RESERVED.has(slug) ? slug : null;
}

export const TENANT_SLUG = new InjectionToken<string | null>('TENANT_SLUG', {
  providedIn: 'root',
  factory: () => slugFromHost(location.hostname),
});

/** Gắn X-Tenant cho lời gọi công khai (không token, chưa có X-Tenant). */
export const tenantInterceptor: HttpInterceptorFn = (req, next) => {
  const slug = inject(TENANT_SLUG);
  if (!slug || !req.url.startsWith('/api/v1/') || req.headers.has('Authorization') || req.headers.has('X-Tenant')) return next(req);
  return next(req.clone({ setHeaders: { 'X-Tenant': slug } }));
};
