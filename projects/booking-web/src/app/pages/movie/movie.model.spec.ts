import { CinemaView, MovieView, ShowtimeView } from '@cinema/api-client';
import { buildClusters, formatsOf, movieFacts, statusText } from './movie.model';

const CINEMAS: CinemaView[] = [
  { id: 'c1', name: 'Mây Xanh Quận 1', address: 'Quận 1, TP Hồ Chí Minh', openingHours: null },
  { id: 'c2', name: 'Mây Xanh Thủ Đức', address: null, openingHours: null },
];

const st = (id: string, cinemaId: string, startsAt: string, format = '2D', language = 'SUB'): ShowtimeView => ({
  id,
  cinemaId,
  roomId: 'r1',
  roomName: 'Phòng 1',
  movieId: 'm1',
  movieTitle: '',
  startsAt,
  endsAt: startsAt,
  salesCloseAt: null,
  format,
  language,
  status: 'ON_SALE',
  prices: {},
});

const MOVIE: MovieView = {
  id: 'm1',
  title: 'Hành Tinh Cuối Cùng',
  durationMinutes: 128,
  ageRating: 'T13',
  genres: ['Khoa học viễn tưởng', 'phiêu lưu'],
  language: 'Tiếng Anh · phụ đề / lồng tiếng Việt',
  description: null,
  director: 'Lâm Hoài Nam',
  castNames: 'Vũ Ngọc Hân, Đặng Quốc Bảo',
  posterUrl: null,
  releaseDate: '2026-12-05',
  status: 'NOW_SHOWING',
  version: 0,
};

const NOW = Date.parse('2026-12-12T03:00:00Z');

describe('buildClusters', () => {
  it('giữ thứ tự cụm, bỏ cụm không có suất', () => {
    const list = buildClusters(CINEMAS, { c1: [], c2: [st('s1', 'c2', '2026-12-12T12:30:00Z')] }, new Map(), NOW);
    expect(list.length).toBe(1);
    expect(list[0]).toMatchObject({ id: 'c2', name: 'Mây Xanh Thủ Đức', address: null });
    expect(list[0].groups[0].times[0]).toMatchObject({ time: '19:30', href: '/suat/s1/chon-ghe' });
  });

  it('cụm thiếu trong byCinema coi như không có suất', () => {
    const list = buildClusters(CINEMAS, { c1: [st('s1', 'c1', '2026-12-12T12:30:00Z')] }, new Map(), NOW);
    expect(list.map((c) => c.id)).toEqual(['c1']);
  });
});

describe('formatsOf', () => {
  it('định dạng khác nhau, sắp tăng', () => {
    expect(formatsOf([st('a', 'c1', '', '3D'), st('b', 'c1', '', '2D'), st('c', 'c2', '', '2D')])).toBe('2D, 3D');
  });

  it('rỗng ⇒ chuỗi rỗng', () => {
    expect(formatsOf([])).toBe('');
  });
});

describe('statusText', () => {
  it('trạng thái + ngày khởi chiếu', () => {
    expect(statusText(MOVIE)).toBe('Đang chiếu · Khởi chiếu 05/12/2026');
    expect(statusText({ ...MOVIE, status: 'COMING_SOON', releaseDate: '2026-12-19' })).toBe('Sắp chiếu · Khởi chiếu 19/12/2026');
  });

  it('thiếu ngày khởi chiếu ⇒ chỉ trạng thái', () => {
    expect(statusText({ ...MOVIE, releaseDate: null })).toBe('Đang chiếu');
  });
});

describe('movieFacts', () => {
  it('đủ dòng theo thứ tự, thể loại nối bằng dấu phẩy', () => {
    expect(movieFacts(MOVIE, '2D, 3D')).toEqual([
      { label: 'Đạo diễn', value: 'Lâm Hoài Nam' },
      { label: 'Diễn viên', value: 'Vũ Ngọc Hân, Đặng Quốc Bảo' },
      { label: 'Thể loại', value: 'Khoa học viễn tưởng, phiêu lưu' },
      { label: 'Ngôn ngữ', value: 'Tiếng Anh · phụ đề / lồng tiếng Việt' },
      { label: 'Định dạng', value: '2D, 3D' },
    ]);
  });

  it('dòng rỗng bị bỏ', () => {
    const rows = movieFacts({ ...MOVIE, director: null, castNames: ' ', genres: [], language: null }, '');
    expect(rows).toEqual([]);
  });
});
