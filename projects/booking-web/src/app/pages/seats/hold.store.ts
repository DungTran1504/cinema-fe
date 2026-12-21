export interface StoredHold {
  holdId: string;
  holdToken: string;
  expiresAt: string;
}

const PREFIX = 'cb-hold:';
const key = (showtimeId: string) => `${PREFIX}${showtimeId}`;
/** Chỉ xoá lượt giữ đã hết hạn quá 1 giờ: không cần biết chính xác độ lệch giờ máy. */
const STALE_MS = 3_600_000;

// localStorage có thể bị chặn (chế độ riêng tư): khi đó chỉ mất khả năng khôi phục sau tải lại.
export function loadHold(showtimeId: string): StoredHold | null {
  return parse(key(showtimeId));
}

/** Xoá các khoá `cb-hold:*` hỏng hoặc hết hạn lâu (suất bỏ dở không quay lại); `toClientMs` đổi giờ server sang giờ máy. */
export function purgeStaleHolds(toClientMs: (serverIso: string) => number): void {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.startsWith(PREFIX));
    for (const k of keys) {
      const exp = toClientMs(parse(k)?.expiresAt ?? '');
      if (!(exp > Date.now() - STALE_MS)) localStorage.removeItem(k);
    }
  } catch {
    // không đọc/xoá được
  }
}

function parse(k: string): StoredHold | null {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? 'null') as Partial<StoredHold> | null;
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

/** Chỉ xoá khi bản lưu của suất đúng là lượt giữ `holdId`: lượt giữ khác (mới hơn) thì để yên. */
export function clearHoldOf(showtimeId: string, holdId: string | undefined): void {
  if (holdId && loadHold(showtimeId)?.holdId === holdId) clearHold(showtimeId);
}
