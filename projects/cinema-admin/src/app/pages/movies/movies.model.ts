import { MovieStatus, MovieView } from '@cinema/api-client';
import { IconName, TabItem, Tone, toRating } from '@cinema/ui';
import { fold } from '../../shared/fold';

/** Thứ tự ở đây cũng là thứ tự tab và thứ tự nhóm trong bảng. */
export const MOVIE_STATUS: Record<MovieStatus, { tone: Tone; icon: IconName; label: string }> = {
  NOW_SHOWING: { tone: 'success', icon: 'film', label: 'Đang chiếu' },
  COMING_SOON: { tone: 'info', icon: 'calendar', label: 'Sắp chiếu' },
  STOPPED: { tone: 'neutral', icon: 'ban', label: 'Ngừng chiếu' },
};
const ORDER = Object.keys(MOVIE_STATUS) as MovieStatus[];

export interface MovieFilter {
  status: MovieStatus | 'all';
  text: string;
  /** 'all' hoặc mã phân loại. */
  rating: string;
}

export function filterMovies(list: MovieView[], f: MovieFilter): MovieView[] {
  const text = fold(f.text);
  return list
    .filter((m) => f.status === 'all' || m.status === f.status)
    .filter((m) => f.rating === 'all' || toRating(m.ageRating) === f.rating)
    .filter((m) => fold(m.title).includes(text))
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
}

/** Số đếm theo cả danh sách, không theo ô tìm hay ô phân loại. */
export function movieTabs(list: MovieView[]): TabItem[] {
  return [
    { value: 'all', label: 'Tất cả', count: list.length },
    ...ORDER.map((s) => ({ value: s, label: MOVIE_STATUS[s].label, count: list.filter((m) => m.status === s).length })),
  ];
}

/** "Tâm lý, gia đình · Tiếng Việt" */
export function movieLine(m: MovieView): string {
  return [m.genres.filter(Boolean).join(', '), m.language].filter(Boolean).join(' · ');
}
