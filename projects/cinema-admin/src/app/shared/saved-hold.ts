import { CounterApi, CounterMethod } from '@cinema/api-client';
import { firstValueFrom } from 'rxjs';
import { DayShow } from './day-shows';

/** Lần thu tiền đã gửi mà chưa có câu trả lời. */
export interface Payment {
  /** Người khác đăng nhập trên máy này thì không được thấy. */
  userId?: string;
  method: CounterMethod;
  given: number | null;
  seats: string[];
  show?: DayShow;
}

export interface SavedHold {
  showtimeId: string;
  holdId: string;
  /** Có thể đã thành đơn: không bao giờ nhả lượt giữ này. */
  unsure?: Payment;
}

const KEY = 'cb-pos-hold';

/** Lượt giữ ở quầy của tab này. Trình duyệt chặn storage thì chỉ mất khả năng khôi phục. */
export const savedHold = {
  read(): SavedHold | null {
    try {
      const v = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Partial<SavedHold> | null;
      if (typeof v?.showtimeId !== 'string' || typeof v.holdId !== 'string') return null;
      const base = { showtimeId: v.showtimeId, holdId: v.holdId };
      return Array.isArray(v.unsure?.seats) ? { ...base, unsure: v.unsure } : base;
    } catch {
      return null;
    }
  },
  save(v: SavedHold): void {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      // không lưu được
    }
  },
  /** Đã biết kết quả thu tiền: bỏ dấu chưa rõ, giữ lượt giữ. */
  settle(holdId: string): void {
    const v = savedHold.read();
    if (v?.unsure && v.holdId === holdId) savedHold.save({ showtimeId: v.showtimeId, holdId });
  },
  /** Chỉ xoá khi bản lưu đúng là lượt giữ này. */
  forget(holdId: string | undefined): void {
    if (!holdId || savedHold.read()?.holdId !== holdId) return;
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // không xoá được
    }
  },
};

/** Nhả lượt giữ còn lưu của quầy. Đang chưa rõ đã thu tiền thì để nguyên cả lượt giữ lẫn bản lưu; lỗi thì server tự nhả khi hết hạn. */
export async function releaseSavedHold(api: CounterApi): Promise<void> {
  const saved = savedHold.read();
  if (!saved || saved.unsure) return;
  savedHold.forget(saved.holdId);
  await firstValueFrom(api.releaseHold(saved.holdId)).catch(() => undefined);
}

const SHOW_KEY = 'cb-pos-show';

/** Suất đang mở ở quầy của tab này, riêng từng người dùng. */
export const savedShow = {
  read(userId: string | undefined): string | undefined {
    try {
      const v = JSON.parse(sessionStorage.getItem(SHOW_KEY) ?? 'null') as { userId?: string; id?: string } | null;
      return v?.userId === userId ? v?.id : undefined;
    } catch {
      return undefined;
    }
  },
  save(userId: string | undefined, id: string | undefined): void {
    try {
      sessionStorage.setItem(SHOW_KEY, JSON.stringify({ userId, id }));
    } catch {
      // không lưu được
    }
  },
};
