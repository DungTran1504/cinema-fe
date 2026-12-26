import { MovieStatus, MovieView, ShowtimeView } from '@cinema/api-client';
import { buildHome } from './home.model';

const movie = (id: string, status: MovieStatus, extra: Partial<MovieView> = {}): MovieView => ({
  id,
  title: `Phim ${id}`,
  durationMinutes: 100,
  ageRating: 'T13',
  genres: ['Hành động', 'Hài'],
  language: null,
  description: null,
  director: null,
  castNames: null,
  posterUrl: null,
  releaseDate: null,
  version: 0,
  status,
  ...extra,
});

const st = (id: string, movieId: string, startsAt: string): ShowtimeView => ({
  id,
  cinemaId: 'c1',
  roomId: 'r1',
  roomName: 'Phòng 1',
  movieId,
  movieTitle: '',
  startsAt,
  endsAt: startsAt,
  salesCloseAt: null,
  format: '2D',
  language: 'SUB',
  status: 'ON_SALE',
  prices: {},
});

const NOW = Date.parse('2026-12-12T03:00:00Z');
const build = (movies: MovieView[], showtimes: ShowtimeView[]) => buildHome(movies, showtimes, new Map(), NOW, '2026-12-12');

describe('buildHome', () => {
  it('phim đang chiếu không có suất bị bỏ', () => {
    const { now } = build([movie('m1', 'NOW_SHOWING'), movie('m2', 'NOW_SHOWING')], [st('s1', 'm2', '2026-12-12T12:30:00Z')]);
    expect(now.map((r) => r.id)).toEqual(['m2']);
  });

  it('sắp theo suất sớm nhất', () => {
    const { now } = build(
      [movie('m1', 'NOW_SHOWING'), movie('m2', 'NOW_SHOWING'), movie('m3', 'NOW_SHOWING')],
      [st('s1', 'm1', '2026-12-12T12:30:00Z'), st('s2', 'm2', '2026-12-12T14:00:00Z'), st('s3', 'm2', '2026-12-12T02:00:00Z'), st('s4', 'm3', '2026-12-12T05:00:00Z')],
    );
    expect(now.map((r) => r.id)).toEqual(['m2', 'm3', 'm1']);
  });

  it('thẻ phim: href có ngày, genre là genres[0], phân loại, thời lượng, giờ chiếu', () => {
    const { now } = build([movie('m1', 'NOW_SHOWING', { posterUrl: '/p.jpg' })], [st('s1', 'm1', '2026-12-12T12:30:00Z')]);
    expect(now[0]).toMatchObject({ id: 'm1', title: 'Phim m1', rating: 'T13', genre: 'Hành động', duration: 100, poster: '/p.jpg', href: '/phim/m1?ngay=2026-12-12' });
    expect(now[0].groups[0].times[0].href).toBe('/suat/s1/chon-ghe');
    expect(now[0].releaseText).toBeUndefined();
  });

  it('phim sắp chiếu có nhãn khởi chiếu, không có giờ chiếu', () => {
    const { now, soon } = build([movie('m5', 'COMING_SOON', { releaseDate: '2026-12-19', genres: [] }), movie('m1', 'NOW_SHOWING')], []);
    expect(now).toEqual([]);
    expect(soon.length).toBe(1);
    expect(soon[0].releaseText).toBe('Khởi chiếu 19/12');
    expect(soon[0].groups).toEqual([]);
    expect(soon[0].genre).toBeUndefined();
  });

  it('phim sắp chiếu đã mở bán suất trong ngày: có giờ chiếu ở Đang chiếu như phim khác, vẫn còn ở Sắp chiếu', () => {
    const { now, soon } = build(
      [movie('m1', 'NOW_SHOWING'), movie('m5', 'COMING_SOON', { releaseDate: '2026-12-19' }), movie('m6', 'COMING_SOON')],
      [st('s1', 'm1', '2026-12-12T14:00:00Z'), st('s5', 'm5', '2026-12-12T12:30:00Z')],
    );
    expect(now.map((r) => r.id)).toEqual(['m5', 'm1']);
    expect(now[0].groups[0].times[0].href).toBe('/suat/s5/chon-ghe');
    expect(now[0].releaseText).toBeUndefined();
    expect(soon.map((r) => [r.id, r.releaseText, r.groups])).toEqual([
      ['m5', 'Khởi chiếu 19/12', []],
      ['m6', undefined, []],
    ]);
  });

  it('phim đã ngừng chiếu thì không hiện dù còn suất', () => {
    const { now, soon } = build([movie('m9', 'STOPPED')], [st('s9', 'm9', '2026-12-12T12:30:00Z')]);
    expect([now, soon]).toEqual([[], []]);
  });
});
