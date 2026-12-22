import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { CheckinRequest, CheckinResult, CheckinStats } from './models';
import { timed } from './timed';

const BASE = '/api/v1/booking/checkin';
const CHECKIN_TIMEOUT_MS = 10_000;

@Injectable({ providedIn: 'root' })
export class CheckinApi {
  private readonly http = inject(HttpClient);

  check(req: CheckinRequest): Observable<CheckinResult> {
    return timed(this.http.post<CheckinResult>(BASE, req), CHECKIN_TIMEOUT_MS);
  }

  stats(showtimeIds: string[]): Observable<CheckinStats> {
    if (!showtimeIds.length) return of({ checkedIn: 0, sold: 0, guestsIn: 0, guests: 0 });
    const params = new HttpParams().set('showtimeId', showtimeIds.join(','));
    return timed(this.http.get<CheckinStats>(`${BASE}/stats`, { params }), CHECKIN_TIMEOUT_MS);
  }
}
