export interface StoredHold {
  holdId: string;
  holdToken: string;
  expiresAt: string;
}

const key = (showtimeId: string) => `cb-hold:${showtimeId}`;

// localStorage có thể bị chặn (chế độ riêng tư): khi đó chỉ mất khả năng khôi phục sau tải lại.
export function loadHold(showtimeId: string): StoredHold | null {
  try {
    const v = JSON.parse(localStorage.getItem(key(showtimeId)) ?? 'null') as Partial<StoredHold> | null;
    if (v && typeof v.holdId === 'string' && typeof v.holdToken === 'string' && typeof v.expiresAt === 'string')
      return { holdId: v.holdId, holdToken: v.holdToken, expiresAt: v.expiresAt };
  } catch {
    // JSON hỏng hoặc không đọc được
  }
  return null;
}

export function saveHold(showtimeId: string, h: StoredHold): void {
  try {
    localStorage.setItem(key(showtimeId), JSON.stringify(h));
  } catch {
    // không lưu được
  }
}

export function clearHold(showtimeId: string): void {
  try {
    localStorage.removeItem(key(showtimeId));
  } catch {
    // không xoá được
  }
}
