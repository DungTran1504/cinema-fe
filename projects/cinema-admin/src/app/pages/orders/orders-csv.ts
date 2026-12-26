import { OrderPage, OrderView } from '@cinema/api-client';
import { formatDateKey, formatTime, formatVND, STATUSES, vnDateKey } from '@cinema/ui';
import { toCsvText } from '../../shared/csv';
import { dayRangeText, orderBadge, OrderFilter, phoneText, seatsText, ShowInfo } from './orders.model';

/** Mức tối đa server cho mỗi trang. */
export const EXPORT_SIZE = 100;
const EXPORT_MAX = 5_000;
const num = (n: number) => formatVND(n, { unit: false });

export class TooManyOrders extends Error {
  constructor(total: number) {
    super(`Có ${num(total)} đơn, nhiều hơn ${num(EXPORT_MAX)}. Bạn chọn khoảng ngày ngắn hơn nhé.`);
  }
}

/** Đọc hết các trang, lần lượt. `load` lỗi thì lỗi luôn, không trả phần đã đọc. */
export async function exportOrders(load: (page: number) => Promise<OrderPage>, onProgress: (done: number, total: number) => void): Promise<OrderView[]> {
  const got = new Map<string, OrderView>();
  let before = 0;
  for (let page = 0; ; ) {
    const { items, total } = await load(page);
    if (total > EXPORT_MAX) throw new TooManyOrders(total);
    for (const o of items) got.set(o.id, o);
    onProgress(got.size, total);
    const left = before - total;
    before = total;
    // Đơn vừa ra khỏi bộ lọc làm các đơn sau dồn lên trang trước: lùi lại đọc để không sót.
    if (left > 0 && page > 0) page = Math.max(0, page - Math.ceil(left / EXPORT_SIZE));
    else if ((page + 1) * EXPORT_SIZE >= total) break;
    else page++;
  }
  return [...got.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

const HEAD = ['Mã đơn', 'Tạo lúc', 'Khách', 'Số điện thoại', 'Cụm', 'Phim', 'Suất', 'Phòng', 'Ghế', 'Số vé', 'Kênh', 'Trạng thái', 'Tổng tiền'];

const dateTime = (iso: string) => `${formatDateKey(vnDateKey(new Date(iso)))} ${formatTime(new Date(iso))}`;

export function ordersCsv(orders: OrderView[]): string {
  return toCsvText([
    HEAD,
    ...orders.map((o) => {
      const counter = o.channel === 'COUNTER';
      return [
        o.code,
        dateTime(o.createdAt),
        counter ? 'Khách tại quầy' : o.customerName,
        phoneText(o.phone ?? ''),
        o.showtime.cinemaName,
        o.showtime.movieTitle,
        dateTime(o.showtime.startsAt),
        o.showtime.roomName,
        seatsText(o),
        o.tickets.filter((t) => t.status !== 'VOID').length,
        STATUSES[counter ? 'counter' : 'online'][2],
        STATUSES[orderBadge(o)][2],
        o.amount,
      ];
    }),
  ]);
}

export function csvName(f: OrderFilter, cinema: string, todayKey: string, show?: ShowInfo): string {
  if (f.tim) return 'Đơn hàng tìm kiếm.csv';
  const at = show && new Date(show.startsAt);
  // Tên file không có dấu hai chấm được.
  const by = f.suat ? `suất${at ? ` ${vnDateKey(at)} ${formatTime(at).replace(':', 'h')}` : ''}` : dayRangeText(f.ngay, todayKey);
  return `Đơn hàng ${cinema} ${by}.csv`;
}
