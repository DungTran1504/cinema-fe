import { ApiError, SeatStateDto } from '@cinema/api-client';
import { fieldErrors, normalizePhone, returnUrlFor, seatLines, validateCustomer } from './checkout.model';

const vip = (seatId: string, label: string, col: number): SeatStateDto => ({ seatId, label, type: 'VIP', price: 95000, status: 'HELD', heldBy: 'ONLINE', row: 5, col, span: 1 });

describe('checkout.model', () => {
  it('normalizePhone', () => {
    expect(normalizePhone('+84 912 345 678')).toBe('0912345678');
    expect(normalizePhone('0912.345.678')).toBe('0912345678');
    expect(normalizePhone('84912345678')).toBe('0912345678');
  });

  it('validateCustomer', () => {
    expect(validateCustomer({ name: '', phone: '', email: '' })).toEqual({
      name: 'Bạn nhập họ tên nhé',
      phone: 'Số điện thoại gồm 10 số, bắt đầu bằng 0',
    });
    expect(validateCustomer({ name: 'a'.repeat(101), phone: '0912 345 678', email: '' })).toEqual({ name: 'Họ tên tối đa 100 ký tự' });
    expect(validateCustomer({ name: 'Nguyễn Minh Anh', phone: '0912 345 678', email: '' })).toEqual({});
    expect(validateCustomer({ name: 'A', phone: '0912345678', email: 'abc' })).toEqual({ email: 'Email chưa đúng dạng, ví dụ ban@email.com' });
  });

  it('fieldErrors', () => {
    const e = new ApiError(400, 'VALIDATION_FAILED', 'x', { fields: { customerName: 'x', email: 'y' } });
    expect(fieldErrors(e)).toEqual({ name: 'Bạn nhập họ tên nhé', email: 'Email chưa đúng dạng, ví dụ ban@email.com' });
    expect(fieldErrors(new ApiError(400, 'VALIDATION_FAILED', 'x'))).toEqual({});
  });

  it('seatLines', () => {
    expect(seatLines([vip('f8', 'F8', 7), vip('f7', 'F7', 6), vip('g1', 'G1', 0)], ['f8', 'f7', 'la'])).toEqual([
      { seat: 'F7', label: 'Ghế F7 · VIP', price: 95000 },
      { seat: 'F8', label: 'Ghế F8 · VIP', price: 95000 },
    ]);
  });

  it('returnUrlFor', () => {
    expect(returnUrlFor('http://may-xanh.localhost:4200')).toBe('http://may-xanh.localhost:4200/don/{orderId}/xac-nhan');
  });
});
