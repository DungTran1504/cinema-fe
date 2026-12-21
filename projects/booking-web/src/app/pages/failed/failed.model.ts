import { IconName } from '@cinema/ui';

export type FailReason = 'failed' | 'cancelled' | 'expired';

/** Đơn đã hủy do khách ở cổng (paymentStatus CANCELLED), hết hạn thanh toán, hoặc cổng báo lỗi. */
export function failReason(o: { status: string; paymentStatus?: string | null }): FailReason {
  if (o.status === 'EXPIRED') return 'expired';
  return o.status === 'CANCELLED' && o.paymentStatus === 'CANCELLED' ? 'cancelled' : 'failed';
}

export const FAIL_TEXT: Record<FailReason, { icon: IconName; title: string; description: string; muted: boolean }> = {
  failed: { icon: 'circle-x', title: 'Thanh toán không thành công', description: 'Cổng thanh toán báo giao dịch không thành công. Bạn chưa bị trừ tiền.', muted: false },
  cancelled: { icon: 'ban', title: 'Bạn đã hủy thanh toán', description: 'Chưa có khoản tiền nào bị trừ.', muted: true },
  expired: { icon: 'hourglass', title: 'Đơn đã hết hạn thanh toán', description: 'Đơn quá thời gian thanh toán nên đã tự hủy. Chưa có khoản tiền nào bị trừ.', muted: true },
};
