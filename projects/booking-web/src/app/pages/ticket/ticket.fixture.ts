import { OrderView } from '@cinema/api-client';

/** Đơn mẫu cho spec màn 6: 2 ghế VIP, mỗi ghế một vé. */
export function paidOrder(over: Partial<OrderView> = {}): OrderView {
  return {
    id: 'o1', code: 'MX-7K3Q9P', status: 'PAID', channel: 'ONLINE', cinemaId: 'c1', amount: 190000, paymentMethod: 'ONLINE', paymentId: 'PM1',
    payUrl: null, paymentExpiresAt: null, createdAt: '2026-12-12T11:00:00Z', paidAt: '2026-12-12T11:01:00Z', customerName: 'A', phone: '0912345678', email: null,
    showtime: { id: 's1', movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: '2026-12-12T12:30:00Z', format: '2D', language: 'SUB', ageRating: 'T13', posterUrl: null },
    seats: [{ seatId: 'f7', label: 'F7', price: 95000, type: 'VIP' }, { seatId: 'f8', label: 'F8', price: 95000, type: 'VIP' }],
    tickets: [{ id: 't7', seatLabel: 'F7', status: 'VALID', qr: 'T.7' }, { id: 't8', seatLabel: 'F8', status: 'VALID', qr: 'T.8' }],
    qr: 'O.x',
    ...over,
  };
}

/** Suất mở bán trước bản vá: không có định dạng, ngôn ngữ, phân loại, poster. */
export function legacyOrder(): OrderView {
  const o = paidOrder();
  return { ...o, showtime: { ...o.showtime, format: null, language: null, ageRating: null, posterUrl: null } };
}
