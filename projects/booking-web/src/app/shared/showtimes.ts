import { Availability, ShowtimeView } from '@cinema/api-client';
import { formatTime, ShowtimeGroup } from '@cinema/ui';

const LANGUAGES: Record<string, string> = { SUB: 'Phụ đề', DUB: 'Lồng tiếng' };

/** "2D" + "SUB" ⇒ "2D · Phụ đề" */
export function formatLabel(format: string, language: string, sep = ' · '): string {
  const lang = LANGUAGES[language] ?? language;
  return lang ? `${format}${sep}${lang}` : format;
}

export function availabilityMap(list: Availability[]): Map<string, Availability> {
  return new Map(list.map((a) => [a.showtimeId, a]));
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
