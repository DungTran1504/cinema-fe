import { MOVIES, movie } from './movies.fixture';
import { filterMovies, MOVIE_STATUS, MovieFilter, movieLine, movieTabs } from './movies.model';

const ALL: MovieFilter = { status: 'all', text: '', rating: 'all' };
const ids = (over: Partial<MovieFilter> = {}, list = MOVIES) => filterMovies(list, { ...ALL, ...over }).map((m) => m.id);

describe('filterMovies', () => {
  it('xếp Đang chiếu, Sắp chiếu, Ngừng chiếu; trong nhóm giữ thứ tự server', () => {
    const before = MOVIES.map((m) => m.id);
    expect(ids()).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6']);
    expect(MOVIES.map((m) => m.id)).toEqual(before);
  });

  it('theo trạng thái', () => {
    expect(ids({ status: 'NOW_SHOWING' })).toEqual(['m1', 'm2', 'm3', 'm4']);
    expect(ids({ status: 'COMING_SOON' })).toEqual(['m5']);
    expect(ids({ status: 'STOPPED' })).toEqual(['m6']);
  });

  it('tìm không dấu, bỏ khoảng trắng thừa', () => {
    expect(ids({ text: 'mua he' })).toEqual(['m2']);
    expect(ids({ text: '  ĐÔI   cat ' })).toEqual(['m6']);
    expect(ids({ text: 'cuoi' })).toEqual(['m1', 'm5']);
    expect(ids({ text: '   ' })).toHaveLength(6);
    expect(ids({ text: 'khong co' })).toEqual([]);
  });

  it('theo phân loại, mã lạ tính là P như trên màn', () => {
    expect(ids({ rating: 'T16' })).toEqual(['m5', 'm6']);
    expect(ids({ rating: 'P' }, [movie('x', 'X', { ageRating: 'C99' }), ...MOVIES])).toEqual(['x', 'm2', 'm4']);
  });

  it('ba điều kiện cùng lúc', () => {
    expect(ids({ status: 'COMING_SOON', text: 'cuoi', rating: 'T16' })).toEqual(['m5']);
    expect(ids({ status: 'NOW_SHOWING', text: 'cuoi', rating: 'T16' })).toEqual([]);
  });
});

it('movieTabs đếm cả danh sách', () => {
  const tabs = (list: typeof MOVIES) => movieTabs(list).map((t) => [t.value, t.label, t.count]);
  expect(tabs(MOVIES)).toEqual([
    ['all', 'Tất cả', 6],
    ['NOW_SHOWING', 'Đang chiếu', 4],
    ['COMING_SOON', 'Sắp chiếu', 1],
    ['STOPPED', 'Ngừng chiếu', 1],
  ]);
  expect(tabs([movie('a', 'A')]).map((t) => t[2])).toEqual([1, 1, 0, 0]);
});

it('MOVIE_STATUS theo d4-Movies', () => {
  expect(MOVIE_STATUS).toEqual({
    NOW_SHOWING: { tone: 'success', icon: 'film', label: 'Đang chiếu' },
    COMING_SOON: { tone: 'info', icon: 'calendar', label: 'Sắp chiếu' },
    STOPPED: { tone: 'neutral', icon: 'ban', label: 'Ngừng chiếu' },
  });
});

it('movieLine: thể loại rồi ngôn ngữ, bỏ phần trống', () => {
  const line = (genres: string[], language: string | null) => movieLine(movie('a', 'A', { genres, language }));
  expect(line(['Tâm lý', 'gia đình'], 'Tiếng Việt')).toBe('Tâm lý, gia đình · Tiếng Việt');
  expect(line([], 'Tiếng Anh · Phụ đề')).toBe('Tiếng Anh · Phụ đề');
  expect(line(['Kinh dị', ''], null)).toBe('Kinh dị');
  expect(line([], '')).toBe('');
});
