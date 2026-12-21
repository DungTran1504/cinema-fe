import { FAIL_TEXT, failReason } from './failed.model';

describe('failReason', () => {
  it('CANCELLED + paymentStatus FAILED ⇒ failed', () => expect(failReason({ status: 'CANCELLED', paymentStatus: 'FAILED' })).toBe('failed'));
  it('CANCELLED + paymentStatus CANCELLED ⇒ cancelled', () => expect(failReason({ status: 'CANCELLED', paymentStatus: 'CANCELLED' })).toBe('cancelled'));
  it('paymentStatus null hoặc thiếu ⇒ failed', () => {
    expect(failReason({ status: 'CANCELLED', paymentStatus: null })).toBe('failed');
    expect(failReason({ status: 'CANCELLED' })).toBe('failed');
  });
  it('EXPIRED ⇒ expired, bất kể paymentStatus', () => {
    expect(failReason({ status: 'EXPIRED' })).toBe('expired');
    expect(failReason({ status: 'EXPIRED', paymentStatus: 'CANCELLED' })).toBe('expired');
  });
  it('chữ theo thiết kế', () => {
    expect(FAIL_TEXT.failed).toEqual({ icon: 'circle-x', title: 'Thanh toán không thành công', description: 'Cổng thanh toán báo giao dịch không thành công. Bạn chưa bị trừ tiền.', muted: false });
    expect(FAIL_TEXT.cancelled).toEqual({ icon: 'ban', title: 'Bạn đã hủy thanh toán', description: 'Chưa có khoản tiền nào bị trừ.', muted: true });
    expect(FAIL_TEXT.expired).toEqual({
      icon: 'hourglass',
      title: 'Đơn đã hết hạn thanh toán',
      description: 'Đơn quá thời gian thanh toán nên đã tự hủy. Chưa có khoản tiền nào bị trừ.',
      muted: true,
    });
  });
});
