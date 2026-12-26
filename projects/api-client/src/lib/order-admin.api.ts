import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { OrderDetail, OrderPage, OrderQuery } from './models';
import { timed } from './timed';

const BASE = '/api/v1/booking/admin/orders';
const TIMEOUT_MS = 15_000;
/** Server còn gọi cổng thanh toán trước khi trả lời. */
const REFUND_TIMEOUT_MS = 20_000;

/** Đơn hàng cho nhân viên; thu ngân không tìm thì chỉ thấy đơn mình bán. */
@Injectable({ providedIn: 'root' })
export class OrderAdminApi {
  private readonly http = inject(HttpClient);

  /** Mới nhất trước. */
  list(q: OrderQuery): Observable<OrderPage> {
    return timed(this.http.get<OrderPage>(BASE, { params: toParams(q) }), TIMEOUT_MS);
  }

  detail(id: string): Observable<OrderDetail> {
    return timed(this.http.get<OrderDetail>(this.order(id)), TIMEOUT_MS);
  }

  /** Hủy cả đơn. Gọi lại được: đơn đã hủy thì trả đơn hiện tại, không hoàn lần hai. Có vé đã soát ⇒ 409 TICKET_USED. */
  refund(id: string, reason: string): Observable<OrderDetail> {
    return timed(this.http.post<OrderDetail>(`${this.order(id)}/refund`, { reason }), REFUND_TIMEOUT_MS);
  }

  private order(id: string): string {
    return `${BASE}/${encodeURIComponent(id)}`;
  }
}

/** Bỏ khóa trống; `false` và 0 vẫn gửi. */
function toParams(q: OrderQuery): HttpParams {
  return Object.entries(q).reduce((p, [key, value]) => {
    const text = String(value ?? '');
    return text ? p.set(key, text) : p;
  }, new HttpParams());
}
