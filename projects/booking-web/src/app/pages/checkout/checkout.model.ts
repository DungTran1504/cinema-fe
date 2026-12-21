import { ApiError, SeatStateDto } from '@cinema/api-client';
import { SEAT_TYPES, toSeatType } from '@cinema/seat-map';

export interface CustomerForm {
  name: string;
  phone: string;
  email: string;
}

export type CustomerErrors = Partial<Record<keyof CustomerForm, string>>;

const NAME_EMPTY = 'Bạn nhập họ tên nhé';
const NAME_LONG = 'Họ tên tối đa 100 ký tự';
const PHONE = 'Số điện thoại gồm 10 số, bắt đầu bằng 0';
const EMAIL = 'Email chưa đúng dạng, ví dụ ban@email.com';

/** Như PhoneNumbers.normalize của backend: chỉ giữ chữ số, +84 / 84 ⇒ 0. */
export function normalizePhone(s: string): string {
  const d = s.replace(/\D/g, '');
  return d.startsWith('84') && d.length === 11 ? '0' + d.slice(2) : d;
}

export function validateCustomer(f: CustomerForm): CustomerErrors {
  const e: CustomerErrors = {};
  const name = f.name.trim();
  if (!name) e.name = NAME_EMPTY;
  else if (name.length > 100) e.name = NAME_LONG;
  if (!/^0\d{9}$/.test(normalizePhone(f.phone))) e.phone = PHONE;
  const email = f.email.trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) e.email = EMAIL;
  return e;
}

/** Lỗi theo ô từ VALIDATION_FAILED của server, dùng chữ của FE. */
export function fieldErrors(e: ApiError): CustomerErrors {
  const raw = e.details['fields'];
  const fields = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const out: CustomerErrors = {};
  if ('customerName' in fields) out.name = NAME_EMPTY;
  if ('phone' in fields) out.phone = PHONE;
  if ('email' in fields) out.email = EMAIL;
  return out;
}

/** "Ghế F7 · VIP" + giá, theo hàng rồi cột; id không có trong sơ đồ thì bỏ. */
export function seatLines(seats: SeatStateDto[], ids: string[]): { seat: string; label: string; price: number }[] {
  const want = new Set(ids);
  return seats
    .filter((s) => want.has(s.seatId))
    .sort((a, b) => a.row - b.row || a.col - b.col)
    .map((s) => ({ seat: s.label, label: `Ghế ${s.label} · ${SEAT_TYPES[toSeatType(s.type)]}`, price: s.price }));
}

/** Chỉ chuyển sang cổng bằng http/https (chặn `javascript:`…). */
export function isHttpUrl(u: string): boolean {
  try {
    return ['http:', 'https:'].includes(new URL(u).protocol);
  } catch {
    return false;
  }
}

/** Backend thay {orderId} bằng mã đơn trước khi gửi cổng thanh toán. */
export function returnUrlFor(origin: string): string {
  return `${origin}/don/{orderId}/xac-nhan`;
}
