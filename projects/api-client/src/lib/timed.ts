import { Observable, throwError, timeout } from 'rxjs';
import { mapApiError, networkError } from './errors';

/** Lời gọi lượt giữ treo quá 15 giây coi như mất mạng: không chặn hàng đợi giữ ghế. */
export const HOLD_TIMEOUT_MS = 15_000;

/** Quá hạn ⇒ NETWORK; lỗi khác thành ApiError. */
export const timed = <T>(o: Observable<T>, ms: number) => o.pipe(timeout({ first: ms, with: () => throwError(networkError) }), mapApiError());
