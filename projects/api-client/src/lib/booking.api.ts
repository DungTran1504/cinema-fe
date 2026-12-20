import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { mapApiError } from './errors';
import { Availability, HoldResult, SeatMapSnapshot } from './models';

const BASE = '/api/v1/booking';
const holdHeaders = (token: string) => new HttpHeaders({ 'X-Hold-Token': token });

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
    return this.http.post<HoldResult>(`${BASE}/holds`, { showtimeId, seatIds }).pipe(mapApiError());
  }

  addSeats(holdId: string, token: string, seatIds: string[]): Observable<HoldResult> {
    return this.http.post<HoldResult>(`${BASE}/holds/${encodeURIComponent(holdId)}/seats`, { seatIds }, { headers: holdHeaders(token) }).pipe(mapApiError());
  }

  removeSeat(holdId: string, token: string, seatId: string): Observable<HoldResult> {
    return this.http.delete<HoldResult>(`${BASE}/holds/${encodeURIComponent(holdId)}/seats/${encodeURIComponent(seatId)}`, { headers: holdHeaders(token) }).pipe(mapApiError());
  }

  releaseHold(holdId: string, token: string): Observable<void> {
    return this.http.delete<void>(`${BASE}/holds/${encodeURIComponent(holdId)}`, { headers: holdHeaders(token) }).pipe(mapApiError());
  }

  getHold(holdId: string, token: string): Observable<HoldResult> {
    return this.http.get<HoldResult>(`${BASE}/holds/${encodeURIComponent(holdId)}`, { headers: holdHeaders(token) }).pipe(mapApiError());
  }
}
