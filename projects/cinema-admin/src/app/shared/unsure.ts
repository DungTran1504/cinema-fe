import { ApiError } from '@cinema/api-client';

/** Mất phản hồi, hoặc server hỏng giữa chừng: có thể đã làm xong. */
export const unsure = (e: ApiError) => e.status === 0 || e.status >= 500;
