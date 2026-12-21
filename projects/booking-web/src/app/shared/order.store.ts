/** Chìa xem đơn (holdToken) lưu theo mã đơn, để mở lại màn xác nhận / vé trên cùng trình duyệt. */
export interface StoredOrder {
  orderId: string;
  holdId: string;
  holdToken: string;
  showtimeId: string;
  startsAt: string;
}

const PREFIX = 'cb-order:';
/** Giữ tới 12 giờ sau giờ chiếu. */
const KEEP_MS = 12 * 3_600_000;

// localStorage có thể bị chặn (chế độ riêng tư): khi đó chỉ mất khả năng mở lại đơn.
export function saveOrder(o: StoredOrder): void {
  try {
    localStorage.setItem(PREFIX + o.orderId, JSON.stringify(o));
  } catch {
    // không lưu được
  }
}

export function loadOrder(orderId: string): StoredOrder | null {
  return parse(PREFIX + orderId);
}

/** Đơn đã lưu của một lượt giữ; nhiều bản thì lấy bản lưu sau cùng. */
export function findOrderByHold(holdId: string): StoredOrder | null {
  let found: StoredOrder | null = null;
  for (const k of keys()) {
    const o = parse(k);
    if (o?.holdId === holdId) found = o;
  }
  return found;
}

export function purgeStaleOrders(now = Date.now()): void {
  try {
    for (const k of keys()) {
      const o = parse(k);
      if (!o || !(Date.parse(o.startsAt) + KEEP_MS > now)) localStorage.removeItem(k);
    }
  } catch {
    // không đọc/xoá được
  }
}

function keys(): string[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.startsWith(PREFIX));
  } catch {
    return [];
  }
}

function parse(k: string): StoredOrder | null {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? 'null') as Partial<StoredOrder> | null;
    if (v && [v.orderId, v.holdId, v.holdToken, v.showtimeId, v.startsAt].every((x) => typeof x === 'string')) return v as StoredOrder;
  } catch {
    // JSON hỏng hoặc không đọc được
  }
  return null;
}
