import { Params } from '@angular/router';
import { Availability, ShowtimeDetail, ShowtimeView } from '@cinema/api-client';
import { formatLabel, formatTime, ShowtimeGroup, vnDateKey } from '@cinema/ui';

export function availabilityMap(list: Availability[]): Map<string, Availability> {
  return new Map(list.map((a) => [a.showtimeId, a]));
}

/** Nơi xem suất khác: trang phim; phim ngừng chiếu (trang phim 404) hoặc chưa biết suất thì trang chủ. */
export function otherShowtimes(d: ShowtimeDetail | undefined): { link: string[]; params: Params } {
  if (!d) return { link: ['/'], params: {} };
  const ngay = vnDateKey(new Date(d.startsAt));
  return d.movie.status === 'STOPPED' ? { link: ['/'], params: { cum: d.cinemaId, ngay } } : { link: ['/phim', d.movie.id], params: { ngay } };
}

/** Chip giờ theo nhóm định dạng (thứ tự xuất hiện đầu), giờ tăng dần; quá giờ đóng bán ⇒ "Ngừng bán". */
export function groupShowtimes(list: ShowtimeView[], avail: Map<string, Availability>, now: number): ShowtimeGroup[] {
  const groups = new Map<string, ShowtimeGroup>();
  for (const s of [...list].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))) {
    const label = formatLabel(s.format, s.language);
    let g = groups.get(label);
    if (!g) groups.set(label, (g = { label, times: [] }));
    const a = avail.get(s.id);
    g.times.push({
      id: s.id,
      time: formatTime(new Date(s.startsAt)),
      seatsLeft: a?.available,
      capacity: a?.total,
      status: s.salesCloseAt && Date.parse(s.salesCloseAt) <= now ? 'closed' : undefined,
      href: `/suat/${s.id}/chon-ghe`,
    });
  }
  return [...groups.values()];
}
