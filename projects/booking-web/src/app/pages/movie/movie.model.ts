import { Availability, CinemaView, MovieView, ShowtimeView } from '@cinema/api-client';
import { formatDateKey, ShowtimeGroup } from '@cinema/ui';
import { groupShowtimes } from '../../shared/showtimes';

export interface ClusterSchedule {
  id: string;
  name: string;
  address: string | null;
  groups: ShowtimeGroup[];
}

export interface MovieFact {
  label: string;
  value: string;
}

/** Lịch theo cụm, giữ thứ tự cụm của rạp; cụm không có suất bị bỏ. */
export function buildClusters(
  cinemas: CinemaView[],
  byCinema: Record<string, ShowtimeView[]>,
  avail: Map<string, Availability>,
  now: number,
): ClusterSchedule[] {
  return cinemas.flatMap((c) => {
    const list = byCinema[c.id] ?? [];
    return list.length ? [{ id: c.id, name: c.name, address: c.address, groups: groupShowtimes(list, avail, now) }] : [];
  });
}

/** API phim không có định dạng ⇒ suy từ suất: "2D, 3D". */
export function formatsOf(list: ShowtimeView[]): string {
  return [...new Set(list.map((s) => s.format))].sort((a, b) => a.localeCompare(b)).join(', ');
}

const STATUS: Partial<Record<MovieView['status'], string>> = { NOW_SHOWING: 'Đang chiếu', COMING_SOON: 'Sắp chiếu' };

/** "Đang chiếu · Khởi chiếu 05/12/2026" */
export function statusText(m: MovieView): string {
  const date = formatDateKey(m.releaseDate);
  return [STATUS[m.status], date && `Khởi chiếu ${date}`].filter(Boolean).join(' · ');
}

/** Bảng thông tin phim; dòng nào rỗng thì bỏ. */
export function movieFacts(m: MovieView, formats: string): MovieFact[] {
  const rows: MovieFact[] = [
    { label: 'Đạo diễn', value: m.director ?? '' },
    { label: 'Diễn viên', value: m.castNames ?? '' },
    { label: 'Thể loại', value: m.genres.join(', ') },
    { label: 'Ngôn ngữ', value: m.language ?? '' },
    { label: 'Định dạng', value: formats },
  ];
  return rows.map((r) => ({ ...r, value: r.value.trim() })).filter((r) => r.value);
}
