import { OrderView } from '@cinema/api-client';
import { SEAT_TYPES, toSeatType } from '@cinema/seat-map';
import { formatLabel, formatTime, formatVND, ticketDate } from '@cinema/ui';
import { normalizePhone } from '../checkout/checkout.model';

export interface LookupForm {
  code: string;
  phone: string;
}

export type LookupErrors = Partial<Record<keyof LookupForm, string>>;

const CODE_EMPTY = 'Bạn nhập mã đơn nhé';
const PHONE = 'Số điện thoại gồm 10 số, bắt đầu bằng 0';

const TICKET_BADGE: Record<string, string> = { VALID: 'not_checked', USED: 'checked_in', VOID: 'cancelled' };

/** Mã đơn gõ thường hay có dấu cách đều tra được; mã in trên từng vé (<mã đơn>-<số>) thì lấy phần mã đơn. */
export function normalizeCode(s: string): string {
  return s.replace(/\s+/g, '').toUpperCase().replace(/^([A-Z0-9]{8})[-–—]?\d{1,3}$/, '$1');
}

export function validateLookup(f: LookupForm): LookupErrors {
  const e: LookupErrors = {};
  if (!normalizeCode(f.code)) e.code = CODE_EMPTY;
  if (!/^0\d{9}$/.test(normalizePhone(f.phone))) e.phone = PHONE;
  return e;
}

/** Mỗi ghế một dòng, kèm nhãn vé cùng nhãn ghế (không có vé thì không nhãn). */
export function lookupSeatLines(o: OrderView): { label: string; meta: string; badge: string | null }[] {
  return o.seats.map((s) => {
    const t = o.tickets.find((x) => x.seatLabel === s.label);
    return {
      label: 'Ghế ' + s.label,
      meta: '· ' + (s.type ? SEAT_TYPES[toSeatType(s.type)] + ' · ' : '') + formatVND(s.price),
      badge: t ? (TICKET_BADGE[t.status] ?? null) : null,
    };
  });
}

export function resultMeta(o: OrderView): { heading: string; place: string; when: string; status: string; open: 'ticket' | 'noseat' | null } {
  const s = o.showtime;
  const open = o.status === 'PAID' ? 'ticket' : ['PAID_NO_SEAT', 'REFUND_PENDING', 'REFUNDED'].includes(o.status) ? 'noseat' : null;
  return {
    heading: 'Kết quả · 1 đơn, ' + o.seats.length + ' vé',
    place: `${s.cinemaName} · ${s.roomName}` + (s.format ? ` · ${formatLabel(s.format, s.language ?? '', ' ')}` : ''),
    when: formatTime(new Date(s.startsAt)) + ' · ' + ticketDate(s.startsAt),
    status: o.status.toLowerCase(),
    open,
  };
}
