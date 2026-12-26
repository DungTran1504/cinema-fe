import { NO_ACCESS, orderLink, orderStep } from './order-step';

describe('orderStep', () => {
  it('bước theo trạng thái đơn', () => {
    expect(orderStep('PENDING_PAYMENT')).toBe('wait');
    expect(orderStep('PAID')).toBe('ticket');
    expect(orderStep('PAID_NO_SEAT')).toBe('ticket');
    expect(orderStep('REFUND_PENDING')).toBe('ticket');
    expect(orderStep('REFUNDED')).toBe('ticket');
    expect(orderStep('CANCELLED')).toBe('failed');
    expect(orderStep('EXPIRED')).toBe('failed');
    expect(orderStep('LẠ')).toBe('wait');
  });

  it('orderLink', () => {
    expect(orderLink('o1', 'failed')).toEqual(['/don', 'o1', 'that-bai']);
    expect(orderLink('o1', 'ticket')).toEqual(['/don', 'o1', 've']);
    expect(orderLink('o1', 'wait')).toEqual(['/don', 'o1', 'xac-nhan']);
  });

  it('chữ không mở được đơn', () => {
    expect(NO_ACCESS).toEqual({
      title: 'Không mở được đơn trên trình duyệt này',
      description: 'Đơn chỉ mở được trên trình duyệt đã đặt vé. Bạn tra cứu bằng mã đơn và số điện thoại nhé.',
      action: 'Tra cứu vé',
    });
  });
});
