import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, of, throwError, timeout } from 'rxjs';
import { mapApiError, networkError } from './errors';
import { Availability, CreateOrderRequest, HoldResult, OrderView, SeatMapSnapshot } from './models';

const BASE = '/api/v1/booking';
const holdHeaders = (token: string) => new HttpHeaders({ 'X-Hold-Token': token });
/** Lời gọi lượt giữ treo quá 15 giây coi như mất mạng: không chặn hàng đợi giữ ghế. */
const HOLD_TIMEOUT_MS = 15_000;
/** Tạo đơn chờ cổng thanh toán (backend chờ tối đa ~9 giây); xem đơn thì 10 giây. */
const ORDER_TIMEOUT_MS = 20_000;
const GET_ORDER_TIMEOUT_MS = 10_000;
const LOOKUP_TIMEOUT_MS = 10_000;
const CANCEL_TIMEOUT_MS = 20_000;
const timed = <T>(o: Observable<T>, ms: number) => o.pipe(timeout({ first: ms, with: () => throwError(networkError) }), mapApiError());
const holdCall = <T>(o: Observable<T>) => timed(o, HOLD_TIMEOUT_MS);

/** API công khai của booking-service: sơ đồ ghế, số ghế còn, giữ ghế. */
@Injectable({ providedIn: 'root' })
export class BookingApi {
  private readonly http = inject(HttpClient);

  seats(showtimeId: string): Observable<SeatMapSnapshot> {
    return this.http.get<SeatMapSnapshot>(`${BASE}/showtimes/${encodeURIComponent(showtimeId)}/seats`).pipe(mapApiError());
  }

  availability(ids: string[]): Observable<Availability[]> {
    if (!ids.length) return of([]);
    const params = new HttpParams().set('ids', ids.join(','));
    return this.http.get<Availability[]>(`${BASE}/showtimes/availability`, { params }).pipe(mapApiError());
  }

  createHold(showtimeId: string, seatIds: string[]): Observable<HoldResult> {
    return holdCall(this.http.post<HoldResult>(`${BASE}/holds`, { showtimeId, seatIds }));
  }

  addSeats(holdId: string, token: string, seatIds: string[]): Observable<HoldResult> {
    return holdCall(this.http.post<HoldResult>(`${BASE}/holds/${encodeURIComponent(holdId)}/seats`, { seatIds }, { headers: holdHeaders(token) }));
  }

  removeSeat(holdId: string, token: string, seatId: string): Observable<HoldResult> {
    return holdCall(this.http.delete<HoldResult>(`${BASE}/holds/${encodeURIComponent(holdId)}/seats/${encodeURIComponent(seatId)}`, { headers: holdHeaders(token) }));
  }

  releaseHold(holdId: string, token: string): Observable<void> {
    return holdCall(this.http.delete<void>(`${BASE}/holds/${encodeURIComponent(holdId)}`, { headers: holdHeaders(token) }));
  }

  getHold(holdId: string, token: string): Observable<HoldResult> {
    return holdCall(this.http.get<HoldResult>(`${BASE}/holds/${encodeURIComponent(holdId)}`, { headers: holdHeaders(token) }));
  }

  /** returnUrl có thể chứa {orderId}: backend thay bằng mã đơn trước khi gửi cổng. */
  createOrder(req: CreateOrderRequest, holdToken: string): Observable<OrderView> {
    return timed(this.http.post<OrderView>(`${BASE}/orders`, req, { headers: holdHeaders(holdToken) }), ORDER_TIMEOUT_MS);
  }

  getOrder(orderId: string, holdToken: string): Observable<OrderView> {
    return timed(this.http.get<OrderView>(`${BASE}/orders/${encodeURIComponent(orderId)}`, { headers: holdHeaders(holdToken) }), GET_ORDER_TIMEOUT_MS);
  }

  /** Tra cứu vé công khai theo mã đơn + SĐT (giới hạn 10 lần/phút/IP). */
  lookup(code: string, phone: string): Observable<OrderView> {
    return timed(this.http.post<OrderView>(`${BASE}/tickets/lookup`, { code, phone }), LOOKUP_TIMEOUT_MS);
  }

  cancelOrder(orderId: string, holdToken: string): Observable<OrderView> {
    return timed(this.http.post<OrderView>(`${BASE}/orders/${encodeURIComponent(orderId)}/cancel`, null, { headers: holdHeaders(holdToken) }), CANCEL_TIMEOUT_MS);
  }
}
