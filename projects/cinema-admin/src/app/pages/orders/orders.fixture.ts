import { OrderAdminApi, OrderDetail, OrderEvent, OrderPage, OrderStatus, OrderView, ShowtimeView } from '@cinema/api-client';
import { of } from 'rxjs';

export const ORDERS_URL = '/api/v1/booking/admin/orders';
/** 19:14 T7 12/12/2026 giờ VN. */
export const NOW = '2026-12-12T12:14:00Z';
export const vnTime = (hm: string, day = '2026-12-12') => new Date(`${day}T${hm}:00+07:00`).toISOString();
/** Mã dạng UUID: địa chỉ chỉ nhận dạng này. */
export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const LATE_SHOW = uid(901);

export interface OrderOver extends Partial<Omit<OrderView, 'showtime'>> {
  showtime?: Partial<OrderView['showtime']>;
}

/** Đơn online đã trả, hai ghế F7, F8. `seats`: "L4*" là ghế đôi. */
export function order(n: number, { showtime, ...over }: OrderOver = {}, seats = ['F7', 'F8']): OrderView {
  return {
    id: uid(n), code: `MX7K3Q${String(n).padStart(2, '0')}`, status: 'PAID', channel: 'ONLINE', cinemaId: 'c1', amount: 190_000, paymentMethod: 'ONLINE', paymentId: null,
    payUrl: null, paymentExpiresAt: null, createdAt: vnTime('19:04'), paidAt: vnTime('19:05'), customerName: 'Nguyễn Minh Anh', phone: '0912345678',
    email: 'minhanh@example.com', qr: null,
    showtime: {
      id: uid(900), movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: vnTime('19:30'), format: '2D', language: 'SUB',
      ageRating: 'T13', posterUrl: null, ...showtime,
    },
    seats: seats.map((s) => ({ seatId: s, label: s.replace('*', ''), price: 95_000, type: s.endsWith('*') ? 'COUPLE' : 'VIP' })),
    tickets: seats.map((s, i) => ({ id: `t${n}-${i}`, seatLabel: s.replace('*', ''), status: 'VALID', qr: null })),
    ...over,
  };
}

/** Đơn quầy: server không có tên, số điện thoại. */
export const counterOrder = (n: number, over: OrderOver = {}, seats?: string[]) =>
  order(n, { channel: 'COUNTER', paymentMethod: 'CASH', customerName: null as unknown as string, phone: null as unknown as string, email: null, ...over }, seats);

export const PAID = order(1);
export const COUNTER = counterOrder(2, { createdAt: vnTime('19:13') }, ['G9', 'G10']);
export const NO_SEAT = order(
  3,
  { status: 'REFUNDED', paidAt: null, createdAt: vnTime('19:06'), customerName: 'Lê Hoàng Phúc', phone: '0903 556 120', tickets: [], showtime: { startsAt: vnTime('20:00'), movieTitle: 'Bóng Đêm Thứ Bảy' } },
  ['L4*'],
);
export const LIST = [PAID, COUNTER, NO_SEAT];

export const event = (status: OrderStatus, hms: string, note: string | null = null, day = '2026-12-12'): OrderEvent => ({
  status, note, at: new Date(`${day}T${hms}+07:00`).toISOString(),
});

/** Đơn đã trả tiền với lịch sử như server ghi: đơn quầy không có bước chờ thanh toán. */
export const detail = (o: OrderView, ...more: OrderEvent[]): OrderDetail => ({
  order: o,
  events: [...(o.channel === 'ONLINE' ? [event('PENDING_PAYMENT', '19:04:11', 'Tạo đơn, chờ thanh toán')] : []), event('PAID', '19:05:41', 'Đã thanh toán'), ...more],
});

/** Đơn sau khi rạp hủy, như server trả. `pending`: cổng thanh toán chưa hoàn xong. */
export function refunded(d: OrderDetail, note: string, { at = NOW, pending = false } = {}): OrderDetail {
  const online = d.order.channel === 'ONLINE';
  const status = online && pending ? 'REFUND_PENDING' : 'REFUNDED';
  const done = online && !pending ? [{ status, note: 'Đã hoàn tiền qua cổng thanh toán', at } as OrderEvent] : [];
  return {
    order: { ...d.order, status, qr: null, refundedAt: status === 'REFUNDED' ? at : null, tickets: d.order.tickets.map((t) => ({ ...t, status: 'VOID', qr: null })) },
    events: [...d.events, { status: online ? 'REFUND_PENDING' : 'REFUNDED', note, at }, ...done],
  };
}

export const pageOf = (items: OrderView[], total = items.length, tickets = total * 2): OrderPage => ({ items, total, tickets });

/** Cho spec của trang khác dựng khung thật: khung không gửi lời gọi đếm đơn chờ hoàn tiền. */
export const NO_REFUNDS = { provide: OrderAdminApi, useValue: { list: () => of(pageOf([])) } };

export const showtime = (id: string, hm: string, over: Partial<ShowtimeView> & { day?: string } = {}): ShowtimeView => {
  const { day, ...rest } = over;
  return {
    id, cinemaId: 'c1', roomId: 'r3', roomName: 'Phòng 3', movieId: 'm1', movieTitle: 'Hành Tinh Cuối Cùng', startsAt: vnTime(hm, day), endsAt: vnTime('23:59', day),
    salesCloseAt: null, format: '2D', language: 'SUB', status: 'ON_SALE', prices: {}, ...rest,
  };
};
export const SHOWS = [
  showtime(LATE_SHOW, '21:45', { movieTitle: 'Mùa Hè Ở Phố Cũ', roomName: 'Phòng 1' }),
  showtime(uid(900), '19:30'),
  showtime(uid(902), '20:00', { movieTitle: 'Bóng Đêm Thứ Bảy', status: 'CANCELLED' }),
];
