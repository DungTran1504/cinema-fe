import { ShowtimeView } from '@cinema/api-client';
import { availabilityMap, formatLabel, groupShowtimes } from './showtimes';

const st = (id: string, startsAt: string, format = '2D', language = 'SUB', salesCloseAt: string | null = null): ShowtimeView => ({
  id,
  cinemaId: 'c1',
  roomId: 'r1',
  roomName: 'Phòng 1',
  movieId: 'm1',
  movieTitle: 'Hành Tinh Cuối Cùng',
  startsAt,
  endsAt: startsAt,
  salesCloseAt,
  format,
  language,
  status: 'ON_SALE',
  prices: {},
});

const NOW = Date.parse('2026-12-12T10:00:00Z');

describe('formatLabel', () => {
  it('phụ đề, lồng tiếng', () => {
    expect(formatLabel('2D', 'SUB')).toBe('2D · Phụ đề');
    expect(formatLabel('3D', 'DUB', ' ')).toBe('3D Lồng tiếng');
  });
});

describe('groupShowtimes', () => {
  it('chip giờ VN, link chọn ghế, ghế còn từ availability', () => {
    const avail = availabilityMap([{ showtimeId: 's1', available: 97, total: 207 }]);
    const [g] = groupShowtimes([st('s1', '2026-12-12T12:30:00Z')], avail, NOW);
    expect(g.label).toBe('2D · Phụ đề');
    expect(g.times).toEqual([{ id: 's1', time: '19:30', seatsLeft: 97, capacity: 207, href: '/suat/s1/chon-ghe' }]);
  });

  it('salesCloseAt đã qua ⇒ ngừng bán', () => {
    const [g] = groupShowtimes(
      [st('s1', '2026-12-12T10:30:00Z', '2D', 'SUB', '2026-12-12T09:59:00Z'), st('s2', '2026-12-12T12:30:00Z', '2D', 'SUB', '2026-12-12T12:45:00Z')],
      new Map(),
      NOW,
    );
    expect(g.times.map((t) => t.status)).toEqual(['closed', undefined]);
  });

  it('2 định dạng ⇒ 2 nhóm theo thứ tự xuất hiện, giờ tăng dần', () => {
    const groups = groupShowtimes(
      [st('s3', '2026-12-12T14:00:00Z', '3D', 'DUB'), st('s2', '2026-12-12T13:00:00Z'), st('s1', '2026-12-12T02:45:00Z'), st('s4', '2026-12-12T07:00:00Z', '3D', 'DUB')],
      new Map(),
      NOW,
    );
    expect(groups.map((g) => g.label)).toEqual(['2D · Phụ đề', '3D · Lồng tiếng']);
    expect(groups.map((g) => g.times.map((t) => t.time))).toEqual([
      ['09:45', '20:00'],
      ['14:00', '21:00'],
    ]);
  });
});
