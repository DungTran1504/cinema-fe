import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { mapApiError } from './errors';
import { CinemaView, CopyResult, MovieView, OpenResult, PriceType, RoomView, ShowtimeInput, ShowtimeView } from './models';
import { timed } from './timed';

const BASE = '/api/v1/core/admin';
/** Mở bán lần lượt từng suất, mỗi suất một giao dịch với booking. */
const OPEN_TIMEOUT_MS = 60_000;
const TIMEOUT_MS = 15_000;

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

  /** Gọi lại được: suất đã mở bán vẫn trả `ok`. */
  openShowtimes(ids: string[]): Observable<OpenResult[]> {
    return timed(this.http.post<OpenResult[]>(`${BASE}/showtimes/open`, { ids }), OPEN_TIMEOUT_MS);
  }

  /** Chép suất chưa hủy của `fromDate` sang `toDate` thành suất nháp; suất trùng giờ bị bỏ. */
  copyShowtimes(r: { cinemaId: string; fromDate: string; toDate: string }): Observable<CopyResult[]> {
    return timed(this.http.post<CopyResult[]>(`${BASE}/showtimes/copy`, r), TIMEOUT_MS);
  }

  /** Bảng giá của cụm; loại chưa đặt giá là 0. */
  prices(cinemaId: string): Observable<Record<PriceType, number>> {
    return timed(this.http.get<Record<PriceType, number>>(`${BASE}/cinemas/${encodeURIComponent(cinemaId)}/prices`), TIMEOUT_MS);
  }

  /** Suất mới là nháp; trùng giờ trong phòng ⇒ 409 SHOWTIME_OVERLAP. */
  createShowtime(r: ShowtimeInput): Observable<ShowtimeView> {
    return timed(this.http.post<ShowtimeView>(`${BASE}/showtimes`, r), TIMEOUT_MS);
  }

  /** Chỉ sửa được suất nháp (409 SHOWTIME_NOT_DRAFT). Loại giá không gửi thì giữ nguyên. */
  updateShowtime(id: string, r: ShowtimeInput): Observable<ShowtimeView> {
    return timed(this.http.put<ShowtimeView>(this.showtime(id), r), TIMEOUT_MS);
  }

  /** Gọi lại được. Đã có vé hoặc đang thanh toán ⇒ 409 HAS_TICKETS; booking không nhận ⇒ 502 SYNC_FAILED, suất giữ nguyên. */
  cancelShowtime(id: string): Observable<ShowtimeView> {
    return timed(this.http.post<ShowtimeView>(`${this.showtime(id)}/cancel`, {}), TIMEOUT_MS);
  }

  private showtime(id: string): string {
    return `${BASE}/showtimes/${encodeURIComponent(id)}`;
  }
}
