import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { mapApiError } from './errors';
import { CinemaView, MovieView, RoomView, ShowtimeView } from './models';

const BASE = '/api/v1/core/admin';

/** Danh mục của rạp cho nhân viên (rạp lấy từ token). */
@Injectable({ providedIn: 'root' })
export class StaffApi {
  private readonly http = inject(HttpClient);

  cinemas(): Observable<CinemaView[]> {
    return this.http.get<CinemaView[]>(`${BASE}/cinemas`).pipe(mapApiError());
  }

  movies(): Observable<MovieView[]> {
    return this.http.get<MovieView[]>(`${BASE}/movies`).pipe(mapApiError());
  }

  /** `date` là ngày giờ VN dạng YYYY-MM-DD (vnDateKey). */
  showtimes(q: { cinemaId: string; date: string }): Observable<ShowtimeView[]> {
    const params = new HttpParams().set('cinemaId', q.cinemaId).set('date', q.date);
    return this.http.get<ShowtimeView[]>(`${BASE}/showtimes`, { params }).pipe(mapApiError());
  }

  /** Phòng theo thứ tự tạo, kèm sơ đồ ghế (có cả ghế hỏng). */
  rooms(cinemaId: string): Observable<RoomView[]> {
    return this.http.get<RoomView[]>(`${BASE}/cinemas/${encodeURIComponent(cinemaId)}/rooms`).pipe(mapApiError());
  }
}
