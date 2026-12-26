import { ParamMap } from '@angular/router';
import { OrderDetail, OrderEvent, OrderQuery, OrderView, ShowtimeView } from '@cinema/api-client';
import { toSeatType } from '@cinema/seat-map';
import { FilterOption, formatDateKey, formatDayLabel, formatTime, formatVND, IconName, parseVnDateKey, Tone, vnDateKey } from '@cinema/ui';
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

const byLabel = (a: string, b: string) => a.localeCompare(b, 'vi', { numeric: true });
export const sortedSeats = (o: OrderView) => [...o.seats].sort((a, b) => byLabel(a.label, b.label));
const seatLabels = (o: OrderView) => sortedSeats(o).map((s) => s.label).join(', ');

export function seatsText(o: OrderView): string {
  return sortedSeats(o)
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

export interface OrderStep {
  title: string;
  time: string;
  note: string;
  kind: '' | 'brand' | 'ok' | 'bad';
  icon: IconName;
}

function stepHead(e: OrderEvent, o: OrderView): Pick<OrderStep, 'title' | 'kind' | 'icon'> {
  switch (e.status) {
    case 'PENDING_PAYMENT':
      return { title: `Tạo đơn, giữ ghế ${seatLabels(o)}`, kind: '', icon: 'armchair' };
    case 'PAID':
      return { title: isCounter(o) ? 'Thu tiền tại quầy, phát vé' : 'Đã thanh toán, phát vé', kind: 'ok', icon: 'check' };
    case 'EXPIRED':
      return { title: 'Hết hạn thanh toán, nhả ghế', kind: '', icon: 'hourglass' };
    case 'CANCELLED':
      return { title: 'Đơn bị hủy trước khi thanh toán', kind: '', icon: 'circle-x' };
    case 'PAID_NO_SEAT':
      return { title: 'Đã trả tiền nhưng ghế không còn', kind: 'bad', icon: 'triangle-alert' };
    case 'REFUND_PENDING':
      return { title: 'Hủy vé, đang hoàn tiền', kind: 'brand', icon: 'rotate-ccw' };
    case 'REFUNDED':
      return { title: 'Đã hoàn tiền', kind: 'ok', icon: 'check' };
    default:
      return { title: e.status, kind: '', icon: 'info' };
  }
}

/** "19:04:11"; không cùng ngày tạo đơn thì "00:00:05, 13/12" */
function stepTime(at: Date, createdAt: string): string {
  const [day, created] = [vnDateKey(at), vnDateKey(new Date(createdAt))];
  return `${formatTime(at)}:${String(at.getUTCSeconds()).padStart(2, '0')}${day === created ? '' : `, ${formatDateKey(day, otherYear(day, created))}`}`;
}

/** Ghi chú server tự ghi, bỏ phần tiêu đề đã nói. Lý do và tên người thì giữ nguyên. */
const PLAIN_NOTES = new Map([
  ['Tạo đơn, chờ thanh toán', ''],
  ['Đã thanh toán', ''],
  ['Hết hạn thanh toán', ''],
  ['Đã thanh toán nhưng ghế đã bị lấy', ''],
  ['Đã hoàn tiền tự động', 'Tự động'],
  ['Đã hoàn tiền qua cổng thanh toán', 'Qua cổng thanh toán'],
]);

export function orderSteps({ order, events }: OrderDetail): OrderStep[] {
  return events.map((e) => {
    const note = e.note ?? '';
    return { ...stepHead(e, order), time: stepTime(new Date(e.at), order.createdAt), note: PLAIN_NOTES.get(note) ?? note };
  });
}

export const isCounter = (o: OrderView) => o.channel === 'COUNTER';
/** Rạp đã hủy vé. Đơn không giữ được ghế cũng REFUNDED nhưng `paidAt` trống. */
export const isCancelled = (o: OrderView) => o.status === 'REFUND_PENDING' || (o.status === 'REFUNDED' && !!o.paidAt);

const card = (o: OrderView) => o.paymentMethod === 'CARD';

export const STARTED_TEXT = 'Suất đã chiếu. Chỉ chủ rạp hủy được đơn này.';
export const usedText = (labels: string[]) => `Vé ${[...labels].sort(byLabel).join(', ')} đã soát nên không hủy đơn được.`;

/** Vì sao đơn đã trả tiền này chưa hủy được. */
export function refundBlock(o: OrderView, owner: boolean, nowMs: number): string | undefined {
  const used = o.tickets.filter((t) => t.status === 'USED').map((t) => t.seatLabel);
  if (used.length) return usedText(used);
  return !owner && Date.parse(o.showtime.startsAt) <= nowMs ? STARTED_TEXT : undefined;
}

export function refundQuestion(o: OrderView): string {
  const money = formatVND(o.amount);
  const back = !isCounter(o)
    ? `Khách được hoàn ${money} qua cổng thanh toán.`
    : `Khi hệ thống báo đã hủy, bạn ${card(o) ? `hoàn ${money} trên máy thẻ` : `trả khách ${money} tiền mặt`}.`;
  return `Vé ${seatLabels(o)} hết hiệu lực ngay, ghế được bán lại. ${back}`;
}

/** Gửi hủy rồi mà không biết server đã làm chưa. */
export const refundUnsure = (o: OrderView) =>
  isCounter(o)
    ? 'Chưa rõ đã hủy chưa. Bạn đừng trả tiền cho khách tới khi đơn hiện Đã hoàn tiền.'
    : 'Chưa rõ đã hủy chưa. Có mạng lại thì bạn xem trạng thái đơn nhé. Tiền hoàn qua cổng thanh toán, bạn không trả cho khách.';

export interface Notice {
  tone: Extract<Tone, 'success' | 'warning' | 'danger' | 'info'>;
  text: string;
}

/** Đơn quầy đã hủy: ai là người trả tiền cho khách, để người mở sau không trả lần hai. Server ghi "Tên · lý do". */
export function payerText({ order, events }: OrderDetail): string {
  const cancel = events.find((e) => e.status === 'REFUNDED');
  if (!isCounter(order) || !isCancelled(order) || !cancel) return '';
  const name = cancel.note?.split(' · ')[0] || 'Nhân viên khác';
  return `${name} hủy đơn này lúc ${stepTime(new Date(cancel.at), order.createdAt).replace(/^(\d+:\d+):\d+/, '$1')} và là người trả tiền cho khách. Nếu không phải bạn thì đừng trả thêm.`;
}

/** Lời báo khi đơn vừa chuyển sang đã hủy. `mine`: do chính lần gửi vừa rồi; người khác hủy thì họ đã được dặn trả tiền. */
export function refundNotice(o: OrderView, mine: boolean): Notice {
  if (isCounter(o))
    return mine
      ? { tone: 'success', text: `Đã hủy đơn. Bây giờ bạn trả khách ${formatVND(o.amount)}${card(o) ? ' trên máy thẻ' : ' tiền mặt'}.` }
      : { tone: 'warning', text: 'Đơn này đã được hủy từ trước, xem người hủy ở Lịch sử trạng thái. Bạn đừng trả tiền cho khách lần nữa.' };
  if (!mine) return { tone: 'info', text: `Đơn ${o.code} đã được hủy từ trước.` };
  return o.status === 'REFUNDED'
    ? { tone: 'success', text: `Đã hủy đơn ${o.code} và hoàn tiền` }
    : { tone: 'warning', text: `Đã hủy đơn ${o.code}. Cổng thanh toán chưa phản hồi, hệ thống tự hoàn tiền sau.` };
}
