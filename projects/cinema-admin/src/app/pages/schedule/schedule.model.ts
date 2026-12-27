import { CopyResult, MovieView, OpenResult, PriceType, RoomView, ShowtimeInput, ShowtimeView } from '@cinema/api-client';
import { formatDateKey, formatTime, TimelineRoom, TimelineShow } from '@cinema/ui';

const MINUTE = 60_000;
/** endsAt của server đã cộng 15 phút dọn phòng. */
export const CLEANUP_MIN = 15;
/** Giờ gợi ý làm tròn lên 15 phút. */
const STEP_MS = 15 * MINUTE;
const COLORS = 6;

/** Suất của ngày đang xem; `around` gồm cả hôm trước và hôm sau, để xét trùng qua nửa đêm. */
export interface DaySchedule {
  day: ShowtimeView[];
  around: ShowtimeView[];
}

/** Dải kết quả của một lần mở bán hoặc chép lịch. */
export interface Notice {
  tone: 'success' | 'warning' | 'danger';
  lead?: string;
  text: string;
  /** Có suất chưa đặt giá: thêm lời dặn và lối tới Bảng giá. */
  unpriced?: boolean;
}

/** Kết quả của hộp tạo/sửa suất. `openError`: đã lưu nháp mà chưa mở bán được. */
export interface ShowtimeSaved {
  show: ShowtimeView;
  opened: boolean;
  openError: string | null;
}

const STATUS: Record<string, TimelineShow['status']> = { DRAFT: 'draft', ON_SALE: 'on_sale', CLOSED: 'closed', CANCELLED: 'cancelled' };

const REASONS: Record<string, string> = {
  PRICE_MISSING: 'chưa đặt giá ghế',
  SYNC_FAILED: 'hệ thống đặt vé chưa nhận, thử lại sau',
  SHOWTIME_NOT_DRAFT: 'suất đã hủy',
  NOT_FOUND: 'suất không còn',
  FORBIDDEN: 'không có quyền ở cụm này',
  TENANT_LOCKED: 'rạp đang bị khóa, bạn liên hệ chủ nền tảng nhé',
  // Suất nháp đã sửa sau một lần mở bán mất phản hồi, mà lần đó khách đã kịp lấy ghế.
  HAS_TICKETS: 'đã có khách giữ hoặc mua ghế',
};

const SEAT_TYPES: PriceType[] = ['NORMAL', 'VIP', 'COUPLE'];
export const TYPE_LABELS: Record<PriceType, string> = { NORMAL: 'Thường', VIP: 'VIP', COUPLE: 'Đôi' };

const startOf = (s: ShowtimeView) => Date.parse(s.startsAt);
const endOf = (s: ShowtimeView) => Date.parse(s.endsAt);
export const showTime = (s: ShowtimeView) => formatTime(new Date(s.startsAt));
/** Đã từng mở bán. */
export const isOpened = (s: ShowtimeView) => s.status === 'ON_SALE' || s.status === 'CLOSED';

/** Đang bán mà phim đã ngừng chiếu: khách không mua online được, chỉ quầy bán. */
export const counterOnly = (s: ShowtimeView, movies: MovieView[]) => s.status === 'ON_SALE' && movies.some((m) => m.id === s.movieId && m.status === 'STOPPED');

export function toTimeline(list: ShowtimeView[], movies: MovieView[], dayStartMs: number): TimelineShow[] {
  const order = new Map(movies.map((m, i) => [m.id, i]));
  return list.map((s) => ({
    id: s.id,
    roomId: s.roomId,
    title: s.movieTitle,
    start: (startOf(s) - dayStartMs) / MINUTE,
    duration: (endOf(s) - startOf(s)) / MINUTE - CLEANUP_MIN,
    color: ((order.get(s.movieId) ?? 0) % COLORS) + 1,
    status: STATUS[s.status] ?? 'closed',
    format: s.format,
    counterOnly: counterOnly(s, movies) || undefined,
  }));
}

export function roomRows(rooms: RoomView[]): TimelineRoom[] {
  return rooms.map((r) => ({ id: r.id, name: r.name, sub: `${r.layout.seats.filter((s) => !s.broken).length} ghế` }));
}

/** Suất vướng bắt đầu sớm nhất; `endMs` gồm cả dọn phòng, chạm mép không tính. */
export function findOverlap(list: ShowtimeView[], roomId: string, startMs: number, endMs: number, exceptId?: string): ShowtimeView | undefined {
  return list
    .filter((s) => s.roomId === roomId && s.id !== exceptId && s.status !== 'CANCELLED' && startOf(s) < endMs && startMs < endOf(s))
    .sort((a, b) => startOf(a) - startOf(b))[0];
}

/** Giờ trống gần nhất từ `fromMs`; `lengthMs` gồm cả dọn phòng. Có thể rơi sang hôm sau. */
export function nextFreeStart(list: ShowtimeView[], roomId: string, fromMs: number, lengthMs: number, exceptId?: string): number {
  const roundUp = (ms: number) => Math.ceil(ms / STEP_MS) * STEP_MS;
  let start = roundUp(fromMs);
  for (let s = findOverlap(list, roomId, start, start + lengthMs, exceptId); s; s = findOverlap(list, roomId, start, start + lengthMs, exceptId)) start = roundUp(endOf(s));
  return start;
}

/** "21:45", "9:05", "2145" ⇒ mốc giờ trong ngày bắt đầu lúc `dayStartMs`; sai ⇒ null. */
export function parseStart(text: string, dayStartMs: number): number | null {
  const m = /^(\d{1,2}):(\d{2})$|^(\d{2})(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const [h, min] = [Number(m[1] ?? m[3]), Number(m[2] ?? m[4])];
  return h < 24 && min < 60 ? dayStartMs + (h * 60 + min) * MINUTE : null;
}

/** Loại ghế phòng này bán được, không tính ghế hỏng. */
export function seatTypes(room: RoomView | undefined): PriceType[] {
  return SEAT_TYPES.filter((t) => room?.layout.seats.some((s) => s.type === t && !s.broken));
}

type Slot = Pick<ShowtimeView, 'roomId' | 'movieId' | 'startsAt' | 'format' | 'language'>;

/** Cùng phòng, phim, giờ, định dạng, âm thanh; không xét giá. */
export function sameSlot(a: Slot, b: Slot): boolean {
  return a.roomId === b.roomId && a.movieId === b.movieId && Date.parse(a.startsAt) === Date.parse(b.startsAt) && a.format === b.format && a.language === b.language;
}

/** Suất trên server mang đúng mọi giá trị đã gửi: lần lưu mất phản hồi thật ra đã xong. */
export function sameShow(s: ShowtimeView, r: ShowtimeInput): boolean {
  return s.status !== 'CANCELLED' && sameSlot(s, r) && SEAT_TYPES.every((t) => r.prices[t] === undefined || s.prices[t] === r.prices[t]);
}

/** Còn mở bán được: suất nháp chưa tới giờ đóng bán. */
export function sellable(s: ShowtimeView, nowMs: number): boolean {
  return s.status === 'DRAFT' && !!s.salesCloseAt && Date.parse(s.salesCloseAt) > nowMs;
}

/** Bấm vào một suất: chọn/bỏ chọn suất nháp, hoặc mở chi tiết (`open`) và giữ nguyên lựa chọn. */
export function pickShow(sel: ReadonlySet<string>, s: ShowtimeView, multi: boolean, nowMs: number): { selected: ReadonlySet<string>; open?: string } {
  if (!sellable(s, nowMs) || !(multi || sel.size)) return { selected: sel, open: s.id };
  const selected = new Set(sel);
  if (!selected.delete(s.id)) selected.add(s.id);
  return { selected };
}

export function openReason(code: string | null): string {
  return REASONS[code ?? ''] ?? `lỗi ${code}`;
}

/** `unsure`: mất phản hồi, nên suất còn nháp có thể sắp mở xong chứ chưa chắc là lỗi. `paused`: rạp đang tạm ngưng bán online. */
export function openNotices(sent: ShowtimeView[], results: OpenResult[], movies: MovieView[], unsure = false, paused = false): Notice[] {
  const byId = new Map(results.map((r) => [r.id, r]));
  const failed = sent.filter((s) => !byId.get(s.id)?.ok);
  const opened = sent.length - failed.length;
  const notices: Notice[] = [];
  if (opened) {
    const stopped = new Set(movies.filter((m) => m.status === 'STOPPED').map((m) => m.id));
    const hidden = sent.filter((s) => byId.get(s.id)?.ok && stopped.has(s.movieId)).length;
    const seen =
      hidden === opened
        ? 'Phim đã ngừng chiếu nên chỉ bán ở quầy, khách không thấy trên trang bán vé.'
        : paused
          ? `Rạp đang tạm ngưng bán online nên khách chưa mua được, quầy bán được ngay.${hidden ? ` Trong đó ${hidden} suất của phim đã ngừng chiếu: chỉ bán ở quầy.` : ''}`
          : `Khách thấy các suất này ngay trên trang bán vé${hidden ? `, trừ ${hidden} suất của phim đã ngừng chiếu: chỉ bán ở quầy` : ''}.`;
    notices.push({ tone: 'success', text: `Đã mở bán ${opened} suất. ${seen}` });
  }
  if (!failed.length) return notices;
  if (unsure) return [...notices, { tone: 'warning', lead: 'Chưa rõ đã mở bán xong chưa.', text: 'Suất nào còn Nháp bên dưới thì bạn mở bán lại nhé.' }];
  const text = failed.map((s) => `${showTime(s)} ${s.movieTitle} (${openReason(byId.get(s.id)?.code ?? null)})`).join(', ');
  const unpriced = failed.some((s) => byId.get(s.id)?.code === 'PRICE_MISSING');
  return [...notices, { tone: 'danger', lead: `Chưa mở bán được ${failed.length} suất:`, text, ...(unpriced && { unpriced }) }];
}

export function savedNotice({ show, opened, openError }: ShowtimeSaved, movies: MovieView[], paused = false): Notice {
  if (opened) return openNotices([show], [{ id: show.id, ok: true, code: null }], movies, false, paused)[0];
  const unpriced = openError === REASONS['PRICE_MISSING'];
  if (openError) return { tone: 'warning', lead: 'Đã lưu nháp nhưng chưa mở bán được:', text: openError, ...(unpriced && { unpriced }) };
  return { tone: 'success', text: `Đã lưu nháp suất ${showTime(show)} ${show.movieTitle} ở ${show.roomName}.` };
}

/** `sources`: suất của ngày nguồn, để ghi giờ và phòng của suất bị bỏ. */
export function copyNotices(fromDate: string, results: CopyResult[], sources: ShowtimeView[]): Notice[] {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const name = (r: CopyResult) => {
    const s = byId.get(r.sourceId);
    return s ? `${showTime(s)} ${s.roomName}` : 'suất vừa thêm';
  };
  const failed = results.filter((r) => !r.newId);
  const overlap = failed.filter((r) => r.code === 'SHOWTIME_OVERLAP');
  const other = failed.filter((r) => r.code !== 'SHOWTIME_OVERLAP');
  const done = `Đã chép ${results.length - failed.length} suất từ ${formatDateKey(fromDate, false)}.`;
  if (!failed.length) return [{ tone: 'success', text: done }];
  const parts = [];
  if (overlap.length) parts.push(`Bỏ ${overlap.length} suất vì trùng giờ: ${overlap.map(name).join(', ')}`);
  if (other.length) parts.push(`Không chép được ${other.length} suất: ${other.map((r) => `${name(r)} (lỗi ${r.code})`).join(', ')}`);
  return [{ tone: 'warning', lead: done, text: parts.join('. ') }];
}
