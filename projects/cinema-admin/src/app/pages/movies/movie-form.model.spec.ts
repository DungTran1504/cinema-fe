import { ApiError, MovieInput, MovieView } from '@cinema/api-client';
import { editInput, LANGUAGES, languageOptions, mergeDraft, MovieDraft, parseMinutes, parseViDate, sameDraft, sameMovie, serverErrors, toDraft, toInput, validateMovie } from './movie-form.model';
import { movie, MOVIES } from './movies.fixture';

const content = (m: MovieView): MovieInput => {
  const { title, durationMinutes, ageRating, genres, language, description, director, castNames, posterUrl, releaseDate, status } = m;
  return { title, durationMinutes, ageRating, genres, language, description, director, castNames, posterUrl, releaseDate, status };
};
const FULL = movie('m', 'Cuộc Đua Cuối Năm', {
  durationMinutes: 115, ageRating: 'T16', genres: ['Hành động', 'Tâm lý'], language: 'Tiếng Anh · Phụ đề', description: 'Dòng một\nDòng hai',
  director: 'Phan Quốc Bảo', castNames: 'Trịnh Gia Huy, Lê Ngọc Mai', posterUrl: '/api/v1/core/public/media/a', releaseDate: '2026-12-19', status: 'COMING_SOON', version: 3,
});
const draft = (over: Partial<MovieDraft> = {}): MovieDraft => ({ ...toDraft(FULL), ...over });

it('phim mới: Sắp chiếu, P, các ô trống', () => {
  expect(toDraft()).toEqual({
    title: '', status: 'COMING_SOON', minutes: '', release: '', language: '', rating: 'P', genres: '', director: '', cast: '', description: '', posterUrl: null,
  });
});

it('toDraft: ô chữ như người dùng sẽ gõ', () => {
  expect(draft()).toEqual({
    title: 'Cuộc Đua Cuối Năm', status: 'COMING_SOON', minutes: '115', release: '19/12/2026', language: 'Tiếng Anh · Phụ đề', rating: 'T16',
    genres: 'Hành động, Tâm lý', director: 'Phan Quốc Bảo', cast: 'Trịnh Gia Huy, Lê Ngọc Mai', description: 'Dòng một\nDòng hai', posterUrl: '/api/v1/core/public/media/a',
  });
});

it.each([FULL, movie('x', 'Toàn ô trống', { genres: [], language: null, releaseDate: null }), ...MOVIES])('đi về không đổi dữ liệu: $title', (m) => {
  expect(toInput(toDraft(m))).toEqual(content(m));
  expect(toInput(toDraft(m), m.version)).toEqual({ ...content(m), version: m.version });
});

it('ngôn ngữ lạ được giữ nguyên', () => {
  const odd = 'Tiếng Anh · phụ đề / lồng tiếng Việt';
  expect(toInput(toDraft(movie('x', 'X', { language: odd }))).language).toBe(odd);
  expect(languageOptions(odd, 'Tiếng Việt')).toEqual(['', ...LANGUAGES, odd]);
  expect(languageOptions('', '')).toEqual(['', ...LANGUAGES]);
  expect(LANGUAGES).toEqual(['Tiếng Việt', 'Tiếng Anh · Phụ đề', 'Tiếng Hàn · Phụ đề', 'Tiếng Nhật · Phụ đề', 'Tiếng Trung · Phụ đề', 'Lồng tiếng Việt']);
});

it('toInput cắt khoảng trắng, ô trống thành null', () => {
  const blank = toInput(draft({ title: '  Phim  A ', minutes: ' 90 ', release: ' ', language: '', genres: ' , ', director: ' ', cast: '\t', description: ' \n ', posterUrl: null }));
  expect(blank).toEqual({
    title: 'Phim  A', durationMinutes: 90, ageRating: 'T16', genres: [], language: null, description: null, director: null, castNames: null, posterUrl: null, releaseDate: null, status: 'COMING_SOON',
  });
  expect('version' in blank).toBe(false);
});

it('thể loại tách dấu phẩy, bỏ trống và trùng', () => {
  expect(toInput(draft({ genres: 'Hành động, , hành động ,Tâm lý' })).genres).toEqual(['Hành động', 'Tâm lý']);
});

it('editInput: ô không đổi thì gửi đúng giá trị server đang có', () => {
  const base = movie('x', 'X', { genres: ['Tâm lý, gia đình'], director: ' An ', description: '', version: 4 });
  expect(editInput({ ...toDraft(base), title: 'Y ' }, base)).toEqual({ ...content(base), title: 'Y', version: 4 });
  expect(editInput({ ...toDraft(base), genres: 'Tâm lý' }, base)).toEqual({ ...content(base), genres: ['Tâm lý'], version: 4 });
});

describe('parseViDate', () => {
  it.each([['19/12/2026', '2026-12-19'], ['1/2/2027', '2027-02-01'], [' 01/01/2027 ', '2027-01-01'], ['29/02/2028', '2028-02-29'], ['31/12/2026', '2026-12-31']])('%s ⇒ %s', (text, key) => {
    expect(parseViDate(text)).toBe(key);
  });
  it.each(['31/02/2026', '29/02/2027', '2026', '19/12', '19/12/26', '2026-12-19', '0/1/2026', '1/13/2026', '19/12/2026x', 'mai', ''])('"%s" ⇒ null', (text) => {
    expect(parseViDate(text)).toBeNull();
  });
});

it('parseMinutes: số nguyên từ 1 đến 400', () => {
  expect(['1', '400', ' 115 ', '0', '401', '-5', '1.5', '1e2', 'abc', ''].map(parseMinutes)).toEqual([1, 400, 115, null, null, null, null, null, null, null]);
});

it('validateMovie', () => {
  const minutes = 'Thời lượng từ 1 đến 400 phút';
  expect(validateMovie(draft())).toEqual({});
  expect(validateMovie(toDraft())).toEqual({ title: 'Bạn nhập tên phim nhé', minutes });
  expect(validateMovie(draft({ title: '   ' }))).toEqual({ title: 'Bạn nhập tên phim nhé' });
  for (const m of ['0', '401', 'abc']) expect(validateMovie(draft({ minutes: m }))).toEqual({ minutes });
  expect(validateMovie(draft({ release: '31/02/2026' }))).toEqual({ release: 'Bạn nhập ngày dạng 19/12/2026 nhé' });
  expect(validateMovie(draft({ release: ' ' }))).toEqual({});
});

it('sameDraft so nội dung, bỏ khoảng trắng hai đầu', () => {
  expect(sameDraft(draft(), draft({ title: ' Cuộc Đua Cuối Năm ' }))).toBe(true);
  for (const over of [{ title: 'X' }, { posterUrl: null }, { rating: 'P' }, { status: 'STOPPED' }, { cast: '' }] as Partial<MovieDraft>[]) expect(sameDraft(draft(), draft(over)), JSON.stringify(over)).toBe(false);
});

it('sameMovie so nội dung, không kể id và version', () => {
  expect(sameMovie({ ...FULL, id: 'khác', version: 9, genres: [...FULL.genres] } as MovieView, content(FULL))).toBe(true);
  const other: Partial<MovieView>[] = [
    { title: 'X' }, { durationMinutes: 1 }, { ageRating: 'P' }, { genres: ['Hành động'] }, { genres: ['Tâm lý', 'Hành động'] }, { language: null }, { description: null },
    { director: null }, { castNames: null }, { posterUrl: null }, { releaseDate: null }, { status: 'STOPPED' },
  ];
  for (const over of other) expect(sameMovie({ ...FULL, ...over }, content(FULL)), JSON.stringify(over)).toBe(false);
});

it('mergeDraft: ô mình đã đổi thì giữ, ô khác theo bản mới', () => {
  const now = draft({ title: 'Tên họ sửa', minutes: '120', rating: 'T18', posterUrl: '/b' });
  expect(mergeDraft(draft({ title: 'Tên mình sửa', cast: 'An' }), draft(), now)).toEqual({ ...now, title: 'Tên mình sửa', cast: 'An' });
  expect(mergeDraft(draft({ posterUrl: null }), draft(), now)).toEqual({ ...now, posterUrl: null });
});

it('serverErrors đổi tên trường của server sang ô của form', () => {
  const e = (fields: unknown) => new ApiError(400, 'VALIDATION_FAILED', 'x', { fields });
  expect(serverErrors(e({ title: 'bắt buộc', durationMinutes: 'từ 1 đến 400 phút', ageRating: 'P, K, T13, T16 hoặc T18', status: 'không hợp lệ', file: 'Ảnh tối đa 2 MB' }))).toEqual({
    title: 'Bắt buộc', minutes: 'Từ 1 đến 400 phút', rating: 'P, K, T13, T16 hoặc T18', status: 'Không hợp lệ', posterUrl: 'Ảnh tối đa 2 MB',
  });
  expect(serverErrors(e({ la: 'x', toString: 'x', title: 5 }))).toEqual({});
  expect(serverErrors(e(undefined))).toEqual({});
  expect(serverErrors(new ApiError(403, 'FORBIDDEN', 'x'))).toEqual({});
});
