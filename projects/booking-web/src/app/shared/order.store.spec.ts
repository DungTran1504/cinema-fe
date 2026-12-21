import { findOrderByHold, latestOrderId, loadOrder, purgeStaleOrders, saveOrder, StoredOrder } from './order.store';

const o = (orderId: string, holdId: string, startsAt = '2026-12-13T12:30:00Z'): StoredOrder => ({ orderId, holdId, holdToken: 't-' + orderId, showtimeId: 's1', startsAt });

describe('order.store', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('lưu rồi đọc lại', () => {
    saveOrder(o('o1', 'h1'));
    expect(loadOrder('o1')).toEqual({ ...o('o1', 'h1'), savedAt: expect.any(Number) });
    expect(loadOrder('o2')).toBeNull();
  });

  it('JSON hỏng ⇒ null', () => {
    localStorage.setItem('cb-order:o1', '{hỏng');
    expect(loadOrder('o1')).toBeNull();
    localStorage.setItem('cb-order:o2', JSON.stringify({ orderId: 'o2' }));
    expect(loadOrder('o2')).toBeNull();
  });

  it('findOrderByHold', () => {
    saveOrder(o('o1', 'h1'));
    saveOrder(o('o2', 'h2'));
    expect(findOrderByHold('h2')?.orderId).toBe('o2');
    expect(findOrderByHold('h9')).toBeNull();
  });

  it('saveOrder ghi thời điểm lưu', () => {
    vi.spyOn(Date, 'now').mockReturnValue(5_000);
    saveOrder(o('o1', 'h1'));
    expect(loadOrder('o1')?.savedAt).toBe(5_000);
  });

  // Thứ tự localStorage.key(i) trên Chrome là thứ tự băm, không phải thứ tự ghi.
  it('nhiều đơn cùng lượt giữ ⇒ lấy đơn lưu sau cùng theo thời điểm, không theo thứ tự khoá', () => {
    const now = vi.spyOn(Date, 'now');
    now.mockReturnValue(2_000);
    saveOrder(o('moi', 'h1'));
    now.mockReturnValue(1_000);
    saveOrder(o('cu', 'h1'));
    localStorage.setItem('cb-order:rat-cu', JSON.stringify(o('rat-cu', 'h1')));
    expect(findOrderByHold('h1')?.orderId).toBe('moi');
  });

  it('purge theo giờ chiếu', () => {
    saveOrder(o('cu', 'h1', '2026-12-12T23:00:00Z'));
    saveOrder(o('moi', 'h2', '2026-12-13T01:00:00Z'));
    localStorage.setItem('cb-order:hong', 'x');
    localStorage.setItem('cb-hold:s1', '{"holdId":"h"}');
    purgeStaleOrders(Date.parse('2026-12-13T12:00:00Z'));
    expect(loadOrder('cu')).toBeNull();
    expect(loadOrder('moi')).not.toBeNull();
    expect(localStorage.getItem('cb-order:hong')).toBeNull();
    expect(localStorage.getItem('cb-hold:s1')).not.toBeNull();
  });

  it('localStorage ném lỗi thì không ném', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('chặn');
    });
    expect(() => saveOrder(o('o1', 'h1'))).not.toThrow();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('chặn');
    });
    expect(loadOrder('o1')).toBeNull();
    expect(findOrderByHold('h1')).toBeNull();
    expect(() => purgeStaleOrders()).not.toThrow();
  });

  describe('latestOrderId', () => {
    it('orderId của server thắng đơn đã lưu', () => {
      saveOrder(o('o-cu', 'h1'));
      expect(latestOrderId({ orderId: 'o2' }, 'h1')).toBe('o2');
    });

    it('server không báo ⇒ đơn lưu sau cùng của lượt giữ', () => {
      const now = vi.spyOn(Date, 'now');
      now.mockReturnValue(1_000);
      saveOrder(o('o1', 'h1'));
      now.mockReturnValue(2_000);
      saveOrder(o('o2', 'h1'));
      expect(latestOrderId({ orderId: null }, 'h1')).toBe('o2');
      expect(latestOrderId({}, 'h1')).toBe('o2');
    });

    it('không có gì ⇒ null', () => {
      expect(latestOrderId({ orderId: null }, 'h1')).toBeNull();
    });
  });
});
