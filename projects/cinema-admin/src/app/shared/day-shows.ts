import { inject, Injectable } from '@angular/core';
import { MovieView, ShowtimeView, StaffApi } from '@cinema/api-client';
import { Prices, pricesOf } from '@cinema/seat-map';
import { formatTime, Rating, startOfVnDay, toRating, vnDateKey } from '@cinema/ui';
import { firstValueFrom } from 'rxjs';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** endsAt của server đã cộng 15 phút dọn phòng. */
const CLEANUP_MS = 15 * MINUTE;
/** Trước giờ này (giờ VN) suất tối qua có thể còn đang chiếu. */
const LATE_NIGHT_HOURS = 4;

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

/** Suất trong ngày của một cụm, cho quầy và cửa soát vé. */
@Injectable({ providedIn: 'root' })
export class DayShowsLoader {
  private readonly api = inject(StaffApi);

  async load(cinemaId: string, nowMs: number): Promise<DayShow[]> {
    const today = startOfVnDay(nowMs).getTime();
    const lateNight = nowMs - today < LATE_NIGHT_HOURS * HOUR;
    const day = (ms: number) => firstValueFrom(this.api.showtimes({ cinemaId, date: vnDateKey(new Date(ms)) }));
    const [movies, todayList, yesterdayList] = await Promise.all([
      firstValueFrom(this.api.movies()),
      day(today),
      lateNight ? day(today - 1) : Promise.resolve([]),
    ]);
    const running = toDayShows(yesterdayList, movies).filter((s) => s.endMs > nowMs);
    const ids = new Set(running.map((s) => s.id));
    return [...running, ...toDayShows(todayList, movies).filter((s) => !ids.has(s.id))];
  }
}
