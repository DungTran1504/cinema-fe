import { ApiError, toApiError } from '@cinema/api-client';
import { firstValueFrom, Observable } from 'rxjs';

/** Mất phản hồi, hoặc server hỏng giữa chừng: có thể đã làm xong. */
export const unsure = (e: ApiError) => e.status === 0 || e.status >= 500;

/** Lý do của một lỗi `unsure`, đứng đầu câu báo. */
export const why = (e: ApiError) => (e.status === 0 ? 'Mất kết nối mạng' : 'Máy chủ đang lỗi');

/** Gọi API mà không ném lỗi. */
export async function attempt<T>(call: Observable<T>): Promise<{ ok: T; error?: undefined } | { ok?: undefined; error: ApiError }> {
  try {
    return { ok: await firstValueFrom(call) };
  } catch (e) {
    return { error: toApiError(e) };
  }
}
