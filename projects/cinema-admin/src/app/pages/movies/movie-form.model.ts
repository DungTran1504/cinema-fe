import { ApiError, MovieInput, MovieStatus, MovieView } from '@cinema/api-client';
import { formatDateKey, parseVnDateKey, Rating, toRating } from '@cinema/ui';

/** Các ô của form phim; ô chữ giữ nguyên như người dùng gõ. */
export interface MovieDraft {
  title: string;
  status: MovieStatus;
  minutes: string;
  release: string;
  language: string;
  rating: Rating;
  genres: string;
  director: string;
  cast: string;
  description: string;
  posterUrl: string | null;
}
export type FieldKey = keyof MovieDraft;
export type FieldErrors = Partial<Record<FieldKey, string>>;
type MovieContent = Omit<MovieInput, 'version'>;

/** Tên trường của server ứng với từng ô. */
const SERVER_NAMES: Record<FieldKey, keyof MovieContent> = {
  title: 'title',
  status: 'status',
  minutes: 'durationMinutes',
  release: 'releaseDate',
  language: 'language',
  rating: 'ageRating',
  genres: 'genres',
  director: 'director',
  cast: 'castNames',
  description: 'description',
  posterUrl: 'posterUrl',
};
export const FIELD_KEYS = Object.keys(SERVER_NAMES) as FieldKey[];

export const LANGUAGES = ['Tiếng Việt', 'Tiếng Anh · Phụ đề', 'Tiếng Hàn · Phụ đề', 'Tiếng Nhật · Phụ đề', 'Tiếng Trung · Phụ đề', 'Lồng tiếng Việt'];

/** '' là chưa chọn; giá trị đang có mà ngoài danh sách thì đứng cuối. */
export const languageOptions = (...current: string[]) => [...new Set(['', ...LANGUAGES, ...current])];

export function toDraft(m?: MovieView): MovieDraft {
  return {
    title: m?.title ?? '',
    status: m?.status ?? 'COMING_SOON',
    minutes: m ? String(m.durationMinutes) : '',
    release: formatDateKey(m?.releaseDate),
    language: m?.language ?? '',
    rating: toRating(m?.ageRating),
    genres: m?.genres.join(', ') ?? '',
    director: m?.director ?? '',
    cast: m?.castNames ?? '',
    description: m?.description ?? '',
    posterUrl: m?.posterUrl ?? null,
  };
}

/** Chỉ gọi khi validateMovie không còn lỗi. */
export function toInput(d: MovieDraft, version?: number): MovieInput {
  return {
    title: d.title.trim(),
    status: d.status,
    durationMinutes: parseMinutes(d.minutes) ?? 0,
    releaseDate: parseViDate(d.release),
    language: d.language.trim() || null,
    ageRating: d.rating,
    genres: splitGenres(d.genres),
    director: d.director.trim() || null,
    castNames: d.cast.trim() || null,
    description: d.description.trim() || null,
    posterUrl: d.posterUrl,
    ...(version === undefined ? {} : { version }),
  };
}

/** Thân gửi khi sửa. Ô không đổi thì gửi đúng giá trị server đang có, vd. thể loại viết liền "Tâm lý, gia đình". */
export function editInput(d: MovieDraft, base: MovieView): MovieInput {
  const old = toDraft(base);
  const kept = FIELD_KEYS.filter((k) => k !== 'rating' && same(d[k], old[k])).map((k) => [SERVER_NAMES[k], base[SERVER_NAMES[k]]]);
  return { ...toInput(d, base.version), ...Object.fromEntries(kept) };
}

/** "Hành động, , hành động" ⇒ một thể loại, giữ cách viết đầu tiên. */
function splitGenres(text: string): string[] {
  const seen = new Map<string, string>();
  for (const g of text.split(',').map((x) => x.trim())) {
    const key = g.normalize('NFC').toLowerCase();
    if (g && !seen.has(key)) seen.set(key, g);
  }
  return [...seen.values()];
}

/** "1/2/2027" ⇒ "2027-02-01"; sai dạng hoặc ngày không có ⇒ null */
export function parseViDate(text: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const key = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return parseVnDateKey(key) && key;
}

/** Số phút hợp lệ, hoặc null. */
export function parseMinutes(text: string): number | null {
  const n = /^\d+$/.test(text.trim()) ? Number(text) : 0;
  return n >= 1 && n <= 400 ? n : null;
}

export function validateMovie(d: MovieDraft): FieldErrors {
  return {
    ...(d.title.trim() ? {} : { title: 'Bạn nhập tên phim nhé' }),
    ...(parseMinutes(d.minutes) ? {} : { minutes: 'Thời lượng từ 1 đến 400 phút' }),
    ...(!d.release.trim() || parseViDate(d.release) ? {} : { release: 'Bạn nhập ngày dạng 19/12/2026 nhé' }),
  };
}

/** Lỗi VALIDATION_FAILED theo từng ô; trường form không có thì bỏ. */
export function serverErrors(e: ApiError): FieldErrors {
  const fields = (e.details['fields'] ?? {}) as Record<string, unknown>;
  // `file` là ảnh vừa tải lên.
  const text = (k: FieldKey) => fields[k === 'posterUrl' ? 'file' : SERVER_NAMES[k]];
  const found = FIELD_KEYS.map((k) => [k, text(k)] as const).filter((x): x is [FieldKey, string] => typeof x[1] === 'string');
  return Object.fromEntries(found.map(([k, v]) => [k, v.charAt(0).toUpperCase() + v.slice(1)]));
}

const same = (a: string | null, b: string | null) => (a?.trim() ?? null) === (b?.trim() ?? null);

export const sameDraft = (a: MovieDraft, b: MovieDraft) => FIELD_KEYS.every((k) => same(a[k], b[k]));

/** Cùng nội dung, không kể id và version. */
export function sameMovie(a: MovieContent, b: MovieContent): boolean {
  return FIELD_KEYS.map((k) => SERVER_NAMES[k]).every((k) => (k === 'genres' ? JSON.stringify(a.genres) === JSON.stringify(b.genres) : a[k] === b[k]));
}

/** Ô mình đã đổi so với `old` thì giữ, ô khác theo bản mới. */
export function mergeDraft(mine: MovieDraft, old: MovieDraft, now: MovieDraft): MovieDraft {
  const changed = FIELD_KEYS.filter((k) => !same(mine[k], old[k])).map((k) => [k, mine[k]]);
  return { ...now, ...Object.fromEntries(changed) };
}
