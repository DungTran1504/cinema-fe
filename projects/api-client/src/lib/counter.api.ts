import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';
import { CounterMethod, HoldResult, OrderView } from './models';
import { HOLD_TIMEOUT_MS, timed } from './timed';

const BASE = '/api/v1/booking';
const CONFIRM_TIMEOUT_MS = 20_000;
const GET_ORDER_TIMEOUT_MS = 10_000;

/** Bán tại quầy: nhân viên nhận diện bằng Bearer, không dùng X-Hold-Token. */
@Injectable({ providedIn: 'root' })
export class CounterApi {
  private readonly http = inject(HttpClient);

  /** `holdId` do quầy tự sinh: gọi lại cùng mã thì server trả đúng lượt giữ đã tạo. */
  createHold(showtimeId: string, seatIds: string[], holdId: string): Observable<HoldResult> {
    return timed(this.http.post<HoldResult>(`${BASE}/holds`, { showtimeId, seatIds, holdId }), HOLD_TIMEOUT_MS);
  }

  addSeats(holdId: string, seatIds: string[]): Observable<HoldResult> {
    return timed(this.http.post<HoldResult>(`${this.hold(holdId)}/seats`, { seatIds }), HOLD_TIMEOUT_MS);
  }

  removeSeat(holdId: string, seatId: string): Observable<HoldResult> {
    return timed(this.http.delete<HoldResult>(`${this.hold(holdId)}/seats/${encodeURIComponent(seatId)}`), HOLD_TIMEOUT_MS);
  }

  releaseHold(holdId: string): Observable<void> {
    return timed(this.http.delete<void>(this.hold(holdId)), HOLD_TIMEOUT_MS);
  }

  getHold(holdId: string): Observable<HoldResult> {
    return timed(this.http.get<HoldResult>(this.hold(holdId)), HOLD_TIMEOUT_MS);
  }

  /** Thu tiền tại quầy; gọi lại cùng holdId trả đúng đơn cũ. */
  confirm(holdId: string, method: CounterMethod): Observable<OrderView> {
    return timed(this.http.post<OrderView>(`${BASE}/counter/orders`, { holdId, paymentMethod: method }), CONFIRM_TIMEOUT_MS);
  }

  order(id: string): Observable<OrderView> {
    const detail = this.http.get<{ order: OrderView }>(`${BASE}/admin/orders/${encodeURIComponent(id)}`);
    return timed(detail, GET_ORDER_TIMEOUT_MS).pipe(map((d) => d.order));
  }

  private hold(holdId: string): string {
    return `${BASE}/holds/${encodeURIComponent(holdId)}`;
  }
}
