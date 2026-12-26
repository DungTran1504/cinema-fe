export type OrderStep = 'wait' | 'ticket' | 'failed';

/** Đơn đang ở bước nào của luồng khách: chờ trả, xem vé (cả khi không giữ được ghế hoặc rạp đã hủy), thất bại. */
export function orderStep(status: string): OrderStep {
  if (['PAID', 'PAID_NO_SEAT', 'REFUND_PENDING', 'REFUNDED'].includes(status)) return 'ticket';
  if (['CANCELLED', 'EXPIRED'].includes(status)) return 'failed';
  return 'wait';
}

const PATHS: Record<OrderStep, string> = { wait: 'xac-nhan', ticket: 've', failed: 'that-bai' };

export function orderLink(id: string, step: OrderStep): string[] {
  return ['/don', id, PATHS[step]];
}

export const NO_ACCESS = {
  title: 'Không mở được đơn trên trình duyệt này',
  description: 'Đơn chỉ mở được trên trình duyệt đã đặt vé. Bạn tra cứu bằng mã đơn và số điện thoại nhé.',
  action: 'Tra cứu vé',
} as const;
