import { inject, Injectable } from '@angular/core';
import { MovieView, ShowtimeView, StaffApi } from '@cinema/api-client';
import { Prices, pricesOf } from '@cinema/seat-map';
import { formatTime, Rating, startOfVnDay, toRating, vnDateKey } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** endsAt của server đã cộng 15 phút dọn phòng. */
const CLEANUP_MS = 15 * MINUTE;
/** Suất bắt đầu trước giờ này (giờ VN) thuộc buổi tối hôm trước; lúc đó suất tối qua cũng có thể còn đang chiếu. */
const LATE_NIGHT_HOURS = 4;
/** Từ giờ này có thêm suất sau 0 giờ của ngày mai, để bán và mở cửa trước nửa đêm. */
const EVENING_HOURS = 20;

export interface DayShow {
  id: string;
  cinemaId: string;
  startMs: number;
  endMs: number;
  closeMs: number;
  time: string;
  endTime: string;
  title: string;
  rating: Rating;
  room: string;
  format: string;
  language: string;
  prices: Prices;
}

export function toDayShows(list: ShowtimeView[], movies: MovieView[]): DayShow[] {
  const byId = new Map(movies.map((m) => [m.id, m]));
  return list
    .filter((s) => s.status !== 'DRAFT' && s.status !== 'CANCELLED')
    .map((s) => {
      const movie = byId.get(s.movieId);
      const startMs = Date.parse(s.startsAt);
      const endMs = movie ? startMs + movie.durationMinutes * MINUTE : Date.parse(s.endsAt) - CLEANUP_MS;
      return {
        id: s.id,
        cinemaId: s.cinemaId,
        startMs,
        endMs,
        closeMs: s.salesCloseAt ? Date.parse(s.salesCloseAt) : startMs,
        time: formatTime(new Date(startMs)),
        endTime: formatTime(new Date(endMs)),
        title: s.movieTitle,
        rating: toRating(movie?.ageRating),
        room: s.roomName,
        format: s.format,
        language: s.language,
        prices: pricesOf(s.prices),
      };
    })
    .sort((a, b) => a.startMs - b.startMs);
}

/** Danh sách "hôm nay" có cả suất tối qua và suất sau 0 giờ: ghi rõ để không lẫn ngày. */
export function dayNote(startMs: number, nowMs: number): string {
  const today = startOfVnDay(nowMs).getTime();
  if (startMs < today) return 'hôm qua';
  return startMs >= today + DAY ? 'ngày mai' : '';
}

/** Suất trong ngày của một cụm, cho quầy và cửa soát vé. */
@Injectable({ providedIn: 'root' })
export class DayShowsLoader {
  private readonly api = inject(StaffApi);

  async load(cinemaId: string, nowMs: number): Promise<DayShow[]> {
    const today = startOfVnDay(nowMs).getTime();
    const tomorrow = today + DAY;
    const lateNight = nowMs - today < LATE_NIGHT_HOURS * HOUR;
    const evening = nowMs - today >= EVENING_HOURS * HOUR;
    const day = (ms: number) => firstValueFrom(this.api.showtimes({ cinemaId, date: vnDateKey(new Date(ms)) }));
    const [movies, todayList, yesterdayList, tomorrowList] = await Promise.all([
      firstValueFrom(this.api.movies()),
      day(today),
      lateNight ? day(today - 1) : Promise.resolve([]),
      evening ? day(tomorrow) : Promise.resolve([]),
    ]);
    const running = toDayShows(yesterdayList, movies).filter((s) => s.endMs > nowMs);
    const afterMidnight = toDayShows(tomorrowList, movies).filter((s) => s.startMs < tomorrow + LATE_NIGHT_HOURS * HOUR);
    const all = [...running, ...toDayShows(todayList, movies), ...afterMidnight];
    return [...new Map(all.map((s) => [s.id, s])).values()];
  }
}
