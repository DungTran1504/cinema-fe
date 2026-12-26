import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CreatedTenant, IssuedStaff, NewTenant, PlatformOverview, PlatformTenant, PlatformTenantDetail, TenantStatus } from './models';
import { timed } from './timed';

const BASE = '/api/v1/core/platform';
const READ_TIMEOUT_MS = 15_000;
/** Ghi xong server còn đẩy sang dịch vụ đặt vé và cổng thanh toán. */
const WRITE_TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 60_000;

/** Quản trị nền tảng, chỉ PLATFORM_ADMIN gọi được. */
@Injectable({ providedIn: 'root' })
export class PlatformApi {
  private readonly http = inject(HttpClient);

  /** Danh sách rạp kèm số liệu; dịch vụ khác chết vẫn trả 200, phần thiếu là null. */
  overview(): Observable<PlatformOverview> {
    return timed(this.http.get<PlatformOverview>(`${BASE}/overview`), READ_TIMEOUT_MS);
  }

  tenant(id: string): Observable<PlatformTenantDetail> {
    return timed(this.http.get<PlatformTenantDetail>(this.url(id)), READ_TIMEOUT_MS);
  }

  /** Server sinh mật khẩu tạm cho chủ rạp, chỉ trả về lần này. */
  create(r: NewTenant): Observable<CreatedTenant> {
    return timed(this.http.post<CreatedTenant>(`${BASE}/tenants`, r), WRITE_TIMEOUT_MS);
  }

  /** Không đặt Content-Type: trình duyệt phải tự thêm boundary. */
  uploadLogo(id: string, file: Blob): Observable<PlatformTenant> {
    const body = new FormData();
    body.append('file', file);
    return timed(this.http.post<PlatformTenant>(`${this.url(id)}/logo`, body), UPLOAD_TIMEOUT_MS);
  }

  setStatus(id: string, status: TenantStatus): Observable<PlatformTenant> {
    return timed(this.http.patch<PlatformTenant>(this.url(id), { status }), WRITE_TIMEOUT_MS);
  }

  /** Đẩy lại khóa đang có sang các dịch vụ; không trả khóa về. */
  resyncMerchant(id: string): Observable<{ merchantCode: string; secret: null }> {
    return timed(this.http.put<{ merchantCode: string; secret: null }>(`${this.url(id)}/merchant`, { regenerateSecret: false }), WRITE_TIMEOUT_MS);
  }

  /** Khóa cũ hết dùng ngay; khóa mới chỉ trả về lần này. Một dịch vụ không nhận ⇒ 502 SYNC_FAILED, khóa cũ giữ nguyên. */
  regenerateSecret(id: string): Observable<{ merchantCode: string; secret: string }> {
    return timed(this.http.put<{ merchantCode: string; secret: string }>(`${this.url(id)}/merchant`, { regenerateSecret: true }), WRITE_TIMEOUT_MS);
  }

  /** Mật khẩu cũ và mọi phiên của chủ rạp đó hết hiệu lực. Đang khóa ⇒ 409 STAFF_LOCKED. */
  reissueOwnerPassword(id: string, userId: string): Observable<IssuedStaff> {
    return timed(this.http.post<IssuedStaff>(`${this.url(id)}/owners/${encodeURIComponent(userId)}/temp-password`, {}), WRITE_TIMEOUT_MS);
  }

  private url(id: string): string {
    return `${BASE}/tenants/${encodeURIComponent(id)}`;
  }
}
