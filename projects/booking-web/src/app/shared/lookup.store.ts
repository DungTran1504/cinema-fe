import { OrderView } from '@cinema/api-client';

const KEY = 'cb-lookup';

// sessionStorage có thể bị chặn: khi đó chỉ mất khả năng mở lại kết quả tra cứu.
export function saveLookup(o: OrderView): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(o));
  } catch {
    // không lưu được
  }
}

export function lastLookup(): OrderView | null {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<OrderView> | null;
    if (v && typeof v.id === 'string' && typeof v.code === 'string') return v as OrderView;
  } catch {
    // JSON hỏng hoặc không đọc được
  }
  return null;
}
