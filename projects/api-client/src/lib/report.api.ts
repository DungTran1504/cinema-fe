import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { mapApiError } from './errors';
import { DayRevenue, ReportSummary } from './models';

const BASE = '/api/v1/booking/admin/reports';

/** Báo cáo của một cụm, cho chủ rạp và quản lý cụm. */
@Injectable({ providedIn: 'root' })
export class ReportApi {
  private readonly http = inject(HttpClient);

  /** `date` là ngày giờ VN dạng YYYY-MM-DD (vnDateKey). */
  summary(cinemaId: string, date: string): Observable<ReportSummary> {
    return this.http.get<ReportSummary>(`${BASE}/summary`, { params: { cinemaId, date } }).pipe(mapApiError());
  }

  /** Đủ 7 ngày tới hôm nay theo giờ server, ngày trống là 0. */
  revenue7d(cinemaId: string): Observable<DayRevenue[]> {
    return this.http.get<DayRevenue[]>(`${BASE}/revenue-7d`, { params: { cinemaId } }).pipe(mapApiError());
  }
}
