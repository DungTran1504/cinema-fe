import { PlatformOverview, PlatformTenant } from '@cinema/api-client';
import { fold, shopHost } from '@cinema/staff';
import { formatDateKey, formatVND, StatDelta, vnDateKey } from '@cinema/ui';

export interface Card {
  value: string;
  hint: string;
  delta?: StatDelta;
}

export interface Cards {
  active: Card;
  tickets: Card & { label: string };
  payments: Card;
}

export interface TenantRow {
  tenant: PlatformTenant;
  /** Địa chỉ trang bán vé. */
  host: string;
  status: 'active' | 'locked';
  cinemas: string;
  tickets: string;
  created: string;
}

/** Không có số: khác với 0. */
export const NONE = '—';
/** Tỉ lệ thanh toán lỗi cũng do dịch vụ đặt vé đếm, không phải cổng thanh toán. */
const DOWN: Card = { value: NONE, hint: 'Dịch vụ đặt vé chưa trả lời' };

export const num = (n: number) => formatVND(n, { unit: false });

/** Một chữ số lẻ; chưa đủ hết thì không ra 100. */
export function percent(part: number, total: number): number {
  const p = Math.round((part / total) * 1000) / 10;
  return part < total ? Math.min(p, 99.9) : p;
}

/** Như `percent`; có dù chỉ một thì không ra "0%". */
export function share(part: number, total: number): string {
  const p = percent(part, total);
  return part > 0 && p === 0 ? '<0,1%' : `${p}%`.replace('.', ',');
}

/** Bằng nhau thì không có. `before` khác 0. */
function change(now: number, before: number): StatDelta | undefined {
  if (now === before) return undefined;
  const p = Math.round(Math.abs(now / before - 1) * 100);
  if (now > before) return { value: p >= 1000 ? `gấp ${num(now / before)} lần` : `${p || '<1'}%`, direction: 'up' };
  return { value: `${now > 0 ? Math.min(p, 99) || '<1' : 100}%`, direction: 'down' };
}

function ticketsCard({ tenants, previousTickets: before }: PlatformOverview, last: string): Card {
  const sold = tenants.map((t) => t.ticketsThisMonth);
  if (before === null || !sold.every((n) => n !== null)) return DOWN;
  const now = sold.reduce((sum, n) => sum + n, 0);
  if (!before) return { value: num(now), hint: `Cùng kỳ ${last} chưa có vé` };
  const delta = change(now, before);
  return delta ? { value: num(now), delta, hint: `so với cùng kỳ ${last}` } : { value: num(now), hint: `ngang cùng kỳ ${last}` };
}

function paymentsCard({ payments }: PlatformOverview): Card {
  if (!payments) return DOWN;
  if (!payments.total) return { value: NONE, hint: 'Chưa có giao dịch nào' };
  return { value: share(payments.failed, payments.total), hint: `${num(payments.failed)} / ${num(payments.total)} giao dịch` };
}

/** Ba thẻ số. Tháng lấy theo `asOf`: server tính "tháng này" theo mốc đó, số cũ vẫn mang đúng tên tháng của nó. */
export function cards(o: PlatformOverview): Cards {
  const month = Number(vnDateKey(new Date(o.asOf)).slice(5, 7));
  const locked = o.tenants.filter((t) => t.status === 'LOCKED').length;
  return {
    active: {
      value: `${num(o.tenants.length - locked)} / ${num(o.tenants.length)}`,
      hint: locked ? `${num(locked)} rạp đang khóa` : 'Không rạp nào bị khóa',
    },
    tickets: { label: `Vé tháng ${month}`, ...ticketsCard(o, `tháng ${month === 1 ? 12 : month - 1}`) },
    payments: paymentsCard(o),
  };
}

/** `host` là địa chỉ đang mở trang này. */
export function toRow(tenant: PlatformTenant, host: string): TenantRow {
  return {
    tenant,
    host: shopHost(tenant.slug, host),
    status: tenant.status === 'LOCKED' ? 'locked' : 'active',
    cinemas: num(tenant.cinemaCount),
    tickets: tenant.ticketsThisMonth === null ? NONE : num(tenant.ticketsThisMonth),
    created: formatDateKey(vnDateKey(new Date(tenant.createdAt))) || NONE,
  };
}

/** Khớp tên (không cần dấu) hoặc tên miền con; dán cả địa chỉ trang bán vé cũng được. */
export function matches(t: PlatformTenant, query: string): boolean {
  const q = fold(query);
  if (fold(t.name).includes(q) || t.slug.includes(q)) return true;
  const [sub, ...rest] = q.replace(/^https?:\/\//, '').split('.');
  return rest.length > 0 && sub === t.slug;
}
