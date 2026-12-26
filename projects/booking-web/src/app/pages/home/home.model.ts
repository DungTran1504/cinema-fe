import { Availability, MovieView, ShowtimeView } from '@cinema/api-client';
import { formatDateKey, Rating, ShowtimeGroup, toRating } from '@cinema/ui';
import { groupShowtimes } from '../../shared/showtimes';

export interface MovieRow {
  id: string;
  title: string;
  rating: Rating;
  genre?: string;
  duration: number;
  poster?: string;
  href: string;
  groups: ShowtimeGroup[];
  releaseText?: string;
}

/** Đang chiếu: phim có suất trong ngày, kể cả phim sắp chiếu đã mở bán; phim có suất sớm hơn lên trước. Sắp chiếu: theo ngày khởi chiếu. */
export function buildHome(
  movies: MovieView[],
  showtimes: ShowtimeView[],
  avail: Map<string, Availability>,
  now: number,
  dateKey: string,
): { now: MovieRow[]; soon: MovieRow[] } {
  const byMovie = new Map<string, ShowtimeView[]>();
  for (const s of showtimes) byMovie.set(s.movieId, [...(byMovie.get(s.movieId) ?? []), s]);

  const row = (m: MovieView, groups: ShowtimeGroup[]): MovieRow => ({
    id: m.id,
    title: m.title,
    rating: toRating(m.ageRating),
    genre: m.genres[0],
    duration: m.durationMinutes,
    poster: m.posterUrl ?? undefined,
    href: `/phim/${m.id}?ngay=${dateKey}`,
    groups,
  });
  const first = (id: string) => Math.min(...(byMovie.get(id) ?? []).map((s) => Date.parse(s.startsAt)));

  const nowRows = movies
    .filter((m) => m.status !== 'STOPPED' && byMovie.has(m.id))
    .sort((a, b) => first(a.id) - first(b.id) || a.title.localeCompare(b.title, 'vi'))
    .map((m) => row(m, groupShowtimes(byMovie.get(m.id)!, avail, now)));
  const soon = movies
    .filter((m) => m.status === 'COMING_SOON')
    .sort((a, b) => (a.releaseDate ?? '9999').localeCompare(b.releaseDate ?? '9999'))
    .map((m) => {
      const date = formatDateKey(m.releaseDate, false);
      return { ...row(m, []), releaseText: date ? `Khởi chiếu ${date}` : undefined };
    });
  return { now: nowRows, soon };
}
