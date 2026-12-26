import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { mapApiError } from './errors';
import {
  AdminCinemaView,
  CinemaInput,
  CopyResult,
  IssuedStaff,
  MovieInput,
  MovieStats,
  MovieView,
  OpenResult,
  PriceBoard,
  PriceType,
  RapSettings,
  RapSettingsInput,
  RoomInput,
  RoomView,
  ShowtimeInput,
  ShowtimeView,
  StaffInput,
  StaffMember,
  StaffPatch,
} from './models';
import { timed } from './timed';

const BASE = '/api/v1/core/admin';
/** Mở bán lần lượt từng suất, mỗi suất một giao dịch với booking. */
const OPEN_TIMEOUT_MS = 60_000;
const TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 60_000;

/** Danh mục của rạp cho nhân viên (rạp lấy từ token). */
@Injectable({ providedIn: 'root' })
export class StaffApi {
  private readonly http = inject(HttpClient);

  cinemas(): Observable<AdminCinemaView[]> {
    return timed(this.http.get<AdminCinemaView[]>(`${BASE}/cinemas`), TIMEOUT_MS);
  }

  /** Chỉ chủ rạp. */
  createCinema(r: CinemaInput): Observable<AdminCinemaView> {
    return timed(this.http.post<AdminCinemaView>(`${BASE}/cinemas`, r), TIMEOUT_MS);
  }

  updateCinema(id: string, r: CinemaInput): Observable<AdminCinemaView> {
    return timed(this.http.put<AdminCinemaView>(this.cinema(id), r), TIMEOUT_MS);
  }

  movies(): Observable<MovieView[]> {
    return timed(this.http.get<MovieView[]>(`${BASE}/movies`), TIMEOUT_MS);
  }

  movieStats(): Observable<MovieStats[]> {
    return timed(this.http.get<MovieStats[]>(`${BASE}/movies/stats`), TIMEOUT_MS);
  }

  createMovie(r: MovieInput): Observable<MovieView> {
    return timed(this.http.post<MovieView>(`${BASE}/movies`, r), TIMEOUT_MS);
  }

  /** `version` không còn là bản mới nhất ⇒ 409 MOVIE_CHANGED; booking không nhận ⇒ 502 SYNC_FAILED, phim giữ nguyên. */
  updateMovie(id: string, r: MovieInput): Observable<MovieView> {
    return timed(this.http.put<MovieView>(`${BASE}/movies/${encodeURIComponent(id)}`, r), TIMEOUT_MS);
  }

  /** Không đặt Content-Type: trình duyệt phải tự thêm boundary. */
  uploadMedia(file: Blob): Observable<{ id: string; url: string }> {
    const body = new FormData();
    body.append('file', file);
    return timed(this.http.post<{ id: string; url: string }>(`${BASE}/media`, body), UPLOAD_TIMEOUT_MS);
  }

  /** `date` là ngày giờ VN dạng YYYY-MM-DD (vnDateKey). */
  showtimes(q: { cinemaId: string; date: string }): Observable<ShowtimeView[]> {
    const params = new HttpParams().set('cinemaId', q.cinemaId).set('date', q.date);
    return this.http.get<ShowtimeView[]>(`${BASE}/showtimes`, { params }).pipe(mapApiError());
  }

  /** Phòng theo thứ tự tạo, kèm sơ đồ ghế (có cả ghế hỏng). */
  rooms(cinemaId: string): Observable<RoomView[]> {
    return timed(this.http.get<RoomView[]>(`${this.cinema(cinemaId)}/rooms`), TIMEOUT_MS);
  }

  room(id: string): Observable<RoomView> {
    return timed(this.http.get<RoomView>(this.roomUrl(id)), TIMEOUT_MS);
  }

  createRoom(cinemaId: string, r: RoomInput): Observable<RoomView> {
    return timed(this.http.post<RoomView>(`${this.cinema(cinemaId)}/rooms`, r), TIMEOUT_MS);
  }

  /** Ghi lại cả sơ đồ. `version` không còn là bản mới nhất ⇒ 409 ROOM_CHANGED, ghế giữ nguyên. */
  updateRoom(id: string, r: RoomInput): Observable<RoomView> {
    return timed(this.http.put<RoomView>(this.roomUrl(id), r), TIMEOUT_MS);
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
    return timed(this.http.get<Record<PriceType, number>>(`${this.cinema(cinemaId)}/prices`), TIMEOUT_MS);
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

  /** Chỉ chủ rạp, cả bốn lời gọi nhân viên. */
  members(): Observable<StaffMember[]> {
    return timed(this.http.get<StaffMember[]>(`${BASE}/staff`), TIMEOUT_MS);
  }

  /** Server sinh mật khẩu tạm, chỉ trả về lần này. */
  createMember(r: StaffInput): Observable<IssuedStaff> {
    return timed(this.http.post<IssuedStaff>(`${BASE}/staff`, r), TIMEOUT_MS);
  }

  updateMember(id: string, r: StaffPatch): Observable<StaffMember> {
    return timed(this.http.patch<StaffMember>(this.member(id), r), TIMEOUT_MS);
  }

  /** Mật khẩu cũ và mọi phiên của người đó hết hiệu lực. Đang khóa ⇒ 409 STAFF_LOCKED. */
  reissuePassword(id: string): Observable<IssuedStaff> {
    return timed(this.http.post<IssuedStaff>(`${this.member(id)}/temp-password`, {}), TIMEOUT_MS);
  }

  /** Bảng giá kèm người sửa lần cuối và các suất sắp chiếu có giá khác. */
  priceBoard(cinemaId: string): Observable<PriceBoard> {
    return timed(this.http.get<PriceBoard>(`${this.cinema(cinemaId)}/price-board`), TIMEOUT_MS);
  }

  /** Loại không gửi thì giữ giá cũ; trả về giá của mọi loại. */
  savePrices(cinemaId: string, r: Partial<Record<PriceType, number>>): Observable<Record<PriceType, number>> {
    return timed(this.http.put<Record<PriceType, number>>(`${this.cinema(cinemaId)}/prices`, r), TIMEOUT_MS);
  }

  /** Chỉ chủ rạp. */
  settings(): Observable<RapSettings> {
    return timed(this.http.get<RapSettings>(`${BASE}/settings`), TIMEOUT_MS);
  }

  /** booking không nhận ⇒ 502 SYNC_FAILED, cài đặt giữ nguyên. */
  saveSettings(r: RapSettingsInput): Observable<RapSettings> {
    return timed(this.http.put<RapSettings>(`${BASE}/settings`, r), TIMEOUT_MS);
  }

  private member(id: string): string {
    return `${BASE}/staff/${encodeURIComponent(id)}`;
  }

  private cinema(id: string): string {
    return `${BASE}/cinemas/${encodeURIComponent(id)}`;
  }

  private roomUrl(id: string): string {
    return `${BASE}/rooms/${encodeURIComponent(id)}`;
  }

  private showtime(id: string): string {
    return `${BASE}/showtimes/${encodeURIComponent(id)}`;
  }
}
