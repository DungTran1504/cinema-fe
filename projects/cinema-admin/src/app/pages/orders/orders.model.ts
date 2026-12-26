import { ParamMap } from '@angular/router';
import { OrderQuery, OrderView, ShowtimeView } from '@cinema/api-client';
import { toSeatType } from '@cinema/seat-map';
import { FilterOption, formatDateKey, formatDayLabel, formatTime, parseVnDateKey, vnDateKey } from '@cinema/ui';
import { shiftDay } from '../../shared/day';

export const PAGE_SIZE = 20;
/** Đủ cho mã đơn, mã vé, số điện thoại viết cách. */
export const SEARCH_MAX = 60;

/** Bộ lọc nằm ở địa chỉ; khóa trống là mặc định. */
export interface OrderFilter {
  /** Trống là hôm nay; `hom-qua`, `7-ngay`, `moi-ngay` hoặc YYYY-MM-DD. */
  ngay: string;
  suat: string;
  kenh: string;
  tt: string;
  tim: string;
  /** Từ 1. */
  trang: number;
  /** Đơn đang mở. */
  don: string;
}

export interface ShowInfo {
  startsAt: string;
  movieTitle: string;
  roomName: string;
}

type Choice = FilterOption & { query: Partial<OrderQuery> };

export const CHANNEL_OPTIONS: Choice[] = [
  { value: '', label: 'Online, Tại quầy', query: {} },
  { value: 'online', label: 'Online', query: { channel: 'ONLINE' } },
  { value: 'quay', label: 'Tại quầy', query: { channel: 'COUNTER' } },
];

export const STATUS_OPTIONS: Choice[] = [
  { value: '', label: 'Tất cả', query: {} },
  { value: 'cho-thanh-toan', label: 'Chờ thanh toán', query: { status: ['PENDING_PAYMENT'] } },
  { value: 'da-thanh-toan', label: 'Đã thanh toán', query: { status: ['PAID'] } },
  { value: 'het-han', label: 'Hết hạn', query: { status: ['EXPIRED'] } },
  { value: 'da-huy', label: 'Đã hủy', query: { status: ['CANCELLED'] } },
  { value: 'dang-hoan', label: 'Đang hoàn tiền', query: { status: ['PAID_NO_SEAT', 'REFUND_PENDING'] } },
  { value: 'da-hoan', label: 'Đã hoàn tiền', query: { status: ['REFUNDED'], noSeat: false } },
  { value: 'khong-giu-duoc-ghe', label: 'Không giữ được ghế', query: { noSeat: true } },
];

const DAY_TEXT: [string, string][] = [
  ['', 'hôm nay'],
  ['hom-qua', 'hôm qua'],
  ['7-ngay', '7 ngày qua'],
  ['moi-ngay', 'mọi ngày'],
];
export const DAY_OPTIONS: FilterOption[] = DAY_TEXT.map(([value, text]) => ({ value, label: text[0].toUpperCase() + text.slice(1) }));

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Giá trị lạ thì về mặc định. */
export function parseFilter(params: ParamMap): OrderFilter {
  const read = (key: string, ok: (v: string) => unknown) => {
    const v = params.get(key) ?? '';
    return ok(v) ? v : '';
  };
  const known = (list: FilterOption[]) => (v: string) => list.some((o) => o.value === v);
  return {
    ngay: read('ngay', (v) => known(DAY_OPTIONS)(v) || parseVnDateKey(v)),
    suat: read('suat', (v) => UUID.test(v)),
    kenh: read('kenh', known(CHANNEL_OPTIONS)),
    tt: read('tt', known(STATUS_OPTIONS)),
    tim: (params.get('tim') ?? '').trim().slice(0, SEARCH_MAX).trim(),
    trang: Number(read('trang', (v) => /^[1-9]\d{0,5}$/.test(v)) || 1),
    don: read('don', (v) => UUID.test(v)),
  };
}

/** Khoảng ngày tính cả hai đầu; mọi ngày thì trống. */
function rangeOf(ngay: string, todayKey: string): { from?: string; to?: string } {
  if (ngay === 'moi-ngay') return {};
  if (ngay === '7-ngay') return { from: shiftDay(todayKey, -6), to: todayKey };
  const day = showsDay(ngay, todayKey);
  return { from: day, to: day };
}

/** Đang tìm thì bỏ mọi bộ lọc khác: người ta đọc mã trên vé cũ mà ra trống thì tưởng đơn không có. */
export function toQuery(f: OrderFilter, cinemaId: string, todayKey: string): OrderQuery {
  const page = { page: f.trang - 1, size: PAGE_SIZE };
  if (f.tim) return { q: f.tim, ...page };
  const pick = (list: Choice[], value: string) => list.find((o) => o.value === value)?.query;
  return {
    cinemaId,
    ...(f.suat ? { showtimeId: f.suat } : rangeOf(f.ngay, todayKey)),
    ...pick(CHANNEL_OPTIONS, f.kenh),
    ...pick(STATUS_OPTIONS, f.tt),
    ...page,
  };
}

/** Ngày để liệt kê suất ở chip Suất; lọc nhiều ngày thì là hôm nay. */
export function showsDay(ngay: string, todayKey: string): string {
  if (ngay === 'hom-qua') return shiftDay(todayKey, -1);
  return parseVnDateKey(ngay) ? ngay : todayKey;
}

export const dayText = (ngay: string) => DAY_TEXT.find(([v]) => v === ngay)?.[1] ?? `ngày ${formatDateKey(ngay)}`;

/** Tên ngày trong tên file: ngày thật, vì mở lại hôm sau thì "hôm nay" hết đúng. */
export function dayRangeText(ngay: string, todayKey: string): string {
  const { from, to } = rangeOf(ngay, todayKey);
  return from ? (from === to ? from : `${from} đến ${to}`) : 'mọi ngày';
}

/** Khóa của STATUSES. Đơn trả tiền mà không giữ được ghế thì `paidAt` trống, kể cả khi đã hoàn. */
export function orderBadge(o: OrderView): string {
  if (o.status === 'PAID_NO_SEAT') return 'refund_pending';
  if (o.status === 'REFUNDED' && !o.paidAt) return 'paid_no_seat';
  return o.status.toLowerCase();
}

/** "0912345678" ⇒ "0912 345 678"; không phải số 10 chữ số thì để nguyên. */
export function phoneText(phone: string): string {
  const digits = phone.replace(/\D/g, '').replace(/^84(?=\d{9}$)/, '0');
  return /^0\d{9}$/.test(digits) ? `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}` : phone;
}

export function seatsText(o: OrderView): string {
  return [...o.seats]
    .sort((a, b) => a.label.localeCompare(b.label, 'vi', { numeric: true }))
    .map((s) => (toSeatType(s.type ?? '') === 'couple' ? `${s.label} (đôi)` : s.label))
    .join(', ');
}

const otherYear = (dayKey: string, todayKey: string) => dayKey.slice(0, 4) !== todayKey.slice(0, 4);

/** "lúc 19:04"; không phải hôm nay thì "lúc 19:04, 11/12" */
export function createdText(o: OrderView, todayKey: string): string {
  const at = new Date(o.createdAt);
  const day = vnDateKey(at);
  return `lúc ${formatTime(at)}${day === todayKey ? '' : `, ${formatDateKey(day, otherYear(day, todayKey))}`}`;
}

/** Dòng nhỏ dưới tên phim: ngày chiếu nếu không phải hôm nay, tên cụm nếu không phải cụm đang chọn. */
export function showNote(o: OrderView, cinemaId: string | undefined, todayKey: string): string {
  const at = new Date(o.showtime.startsAt);
  const day = vnDateKey(at);
  const date = day === todayKey ? '' : formatDayLabel(at).full + (otherYear(day, todayKey) ? `/${day.slice(0, 4)}` : '');
  return [date, o.cinemaId === cinemaId ? '' : o.showtime.cinemaName].filter(Boolean).join(' · ');
}

export const showLabel = (s: ShowInfo) => `${formatTime(new Date(s.startsAt))} ${s.movieTitle} · ${s.roomName}`;

export function showOptions(list: ShowtimeView[]): FilterOption[] {
  return list
    .filter((s) => s.status !== 'CANCELLED')
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.roomName.localeCompare(b.roomName, 'vi', { numeric: true }))
    .map((s) => ({ value: s.id, label: showLabel(s) }));
}
