import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { mapApiError } from './errors';
import { CinemaView, MovieStatus, MovieView, ShowtimeDetail, ShowtimeView, TenantInfo } from './models';

const BASE = '/api/v1/core/public';

/** API công khai của core-api (rạp lấy từ X-Tenant). */
@Injectable({ providedIn: 'root' })
export class CatalogApi {
  private readonly http = inject(HttpClient);

  tenant(): Observable<TenantInfo> {
    return this.http.get<TenantInfo>(`${BASE}/tenant`).pipe(mapApiError());
  }

  cinemas(): Observable<CinemaView[]> {
    return this.http.get<CinemaView[]>(`${BASE}/cinemas`).pipe(mapApiError());
  }

  movies(status?: MovieStatus): Observable<MovieView[]> {
    const params = status ? new HttpParams().set('status', status) : undefined;
    return this.http.get<MovieView[]>(`${BASE}/movies`, { params }).pipe(mapApiError());
  }

  movie(id: string): Observable<MovieView> {
    return this.http.get<MovieView>(`${BASE}/movies/${encodeURIComponent(id)}`).pipe(mapApiError());
  }

  /** `date` là ngày giờ VN dạng YYYY-MM-DD (vnDateKey). */
  showtimes(q: { cinemaId: string; date: string; movieId?: string }): Observable<ShowtimeView[]> {
    let params = new HttpParams().set('cinemaId', q.cinemaId).set('date', q.date);
    if (q.movieId) params = params.set('movieId', q.movieId);
    return this.http.get<ShowtimeView[]>(`${BASE}/showtimes`, { params }).pipe(mapApiError());
  }

  showtime(id: string): Observable<ShowtimeDetail> {
    return this.http.get<ShowtimeDetail>(`${BASE}/showtimes/${encodeURIComponent(id)}`).pipe(mapApiError());
  }
}
