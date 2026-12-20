import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, of, throwError, timeout } from 'rxjs';
import { mapApiError, networkError } from './errors';
import { Availability, HoldResult, SeatMapSnapshot } from './models';

const BASE = '/api/v1/booking';
const holdHeaders = (token: string) => new HttpHeaders({ 'X-Hold-Token': token });
/** Lời gọi lượt giữ treo quá 15 giây coi như mất mạng: không chặn hàng đợi giữ ghế. */
const HOLD_TIMEOUT_MS = 15_000;
const holdCall = <T>(o: Observable<T>) => o.pipe(timeout({ first: HOLD_TIMEOUT_MS, with: () => throwError(networkError) }), mapApiError());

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
}
