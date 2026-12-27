import { ApiError } from '@cinema/api-client';

export interface LoadFailure {
  kind: 'error' | 'offline' | 'forbidden';
  description?: string;
}

/** Màn lỗi khi chưa có dữ liệu. Chọn theo lỗi, không theo LiveData.status: server lỗi 3 lần liền cũng bị coi là 'offline'. */
export function loadFailure(e: ApiError | undefined, what: string, secret = what): LoadFailure {
  if (e?.code === 'NETWORK') return { kind: 'offline' };
  if (e?.status === 403)
    return { kind: 'forbidden', description: `Tài khoản của bạn chưa được cấp quyền xem ${secret} của cụm này. Liên hệ chủ rạp nếu bạn cần quyền này.` };
  if (e && e.status >= 500)
    return { kind: 'error', description: `Máy chủ không phản hồi khi tải ${what} (mã lỗi ${e.status}). Dữ liệu của bạn không bị ảnh hưởng.` };
  return { kind: 'error' };
}
