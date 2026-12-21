import { findOrderByHold, loadOrder, purgeStaleOrders, saveOrder, StoredOrder } from './order.store';

const o = (orderId: string, holdId: string, startsAt = '2026-12-13T12:30:00Z'): StoredOrder => ({ orderId, holdId, holdToken: 't-' + orderId, showtimeId: 's1', startsAt });

describe('order.store', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it('lưu rồi đọc lại', () => {
    saveOrder(o('o1', 'h1'));
    expect(loadOrder('o1')).toEqual(o('o1', 'h1'));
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
});
