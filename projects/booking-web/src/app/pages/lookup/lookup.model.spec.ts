import { legacyOrder, paidOrder } from '../ticket/ticket.fixture';
import { lookupSeatLines, normalizeCode, resultMeta, validateLookup } from './lookup.model';

describe('lookup.model', () => {
  it('normalizeCode bỏ khoảng trắng và viết hoa', () => {
    expect(normalizeCode(' mx 7k3q9p ')).toBe('MX7K3Q9P');
  });

  it('normalizeCode nhận cả mã in trên từng vé', () => {
    expect(normalizeCode('5puqts2k-2')).toBe('5PUQTS2K');
    expect(normalizeCode('5PUQTS2K - 12')).toBe('5PUQTS2K');
  });

  it('validateLookup: trống thì 2 lỗi đúng chữ', () => {
    expect(validateLookup({ code: '', phone: '' })).toEqual({ code: 'Bạn nhập mã đơn nhé', phone: 'Số điện thoại gồm 10 số, bắt đầu bằng 0' });
    expect(validateLookup({ code: '  ', phone: '0912345678' })).toEqual({ code: 'Bạn nhập mã đơn nhé' });
  });

  it('validateLookup: SĐT có +84, dấu cách, dấu chấm đều hợp lệ', () => {
    expect(validateLookup({ code: 'A', phone: '+84 912.345.678' })).toEqual({});
    expect(validateLookup({ code: 'A', phone: '0912 345 678' })).toEqual({});
    expect(validateLookup({ code: 'A', phone: '12345' }).phone).toBeDefined();
  });

  it('lookupSeatLines: loại ghế, giá và trạng thái vé', () => {
    const o = paidOrder({
      seats: [{ seatId: 'f7', label: 'F7', price: 95000, type: 'VIP' }, { seatId: 'f8', label: 'F8', price: 95000, type: 'VIP' }, { seatId: 'f9', label: 'F9', price: 95000, type: null as unknown as string }, { seatId: 'f10', label: 'F10', price: 95000, type: 'VIP' }],
      tickets: [{ id: 't7', seatLabel: 'F7', status: 'VALID', qr: 'a' }, { id: 't8', seatLabel: 'F8', status: 'USED', qr: 'b' }, { id: 't10', seatLabel: 'F10', status: 'VOID', qr: 'c' }],
    });
    expect(lookupSeatLines(o)).toEqual([
      { label: 'Ghế F7', meta: '· VIP · 95.000\u00a0₫', badge: 'not_checked' },
      { label: 'Ghế F8', meta: '· VIP · 95.000\u00a0₫', badge: 'checked_in' },
      { label: 'Ghế F9', meta: '· 95.000\u00a0₫', badge: null },
      { label: 'Ghế F10', meta: '· VIP · 95.000\u00a0₫', badge: 'cancelled' },
    ]);
  });

  it('resultMeta: tiêu đề, nơi chiếu, giờ, trạng thái', () => {
    const m = resultMeta(paidOrder());
    expect(m).toEqual({
      heading: 'Kết quả · 1 đơn, 2 vé',
      place: 'Mây Xanh Quận 1 · Phòng 3 · 2D Phụ đề',
      when: '19:30 · T7 · 12/12/2026',
      status: 'paid',
      open: 'ticket',
    });
  });

  it('resultMeta: nút mở theo nhóm trạng thái', () => {
    expect(resultMeta(paidOrder({ status: 'PAID_NO_SEAT' })).open).toBe('noseat');
    expect(resultMeta(paidOrder({ status: 'REFUND_PENDING' })).open).toBe('noseat');
    expect(resultMeta(paidOrder({ status: 'REFUNDED' })).open).toBe('noseat');
    expect(resultMeta(paidOrder({ status: 'CANCELLED' })).open).toBeNull();
    expect(resultMeta(paidOrder({ status: 'EXPIRED' })).open).toBeNull();
    expect(resultMeta(paidOrder({ status: 'PAID_NO_SEAT' })).status).toBe('paid_no_seat');
  });

  it('suất cũ thiếu snapshot thì place không có null', () => {
    const m = resultMeta(legacyOrder());
    expect(m.place).toBe('Mây Xanh Quận 1 · Phòng 3');
    expect(JSON.stringify(m)).not.toMatch(/null|undefined/);
  });
});
