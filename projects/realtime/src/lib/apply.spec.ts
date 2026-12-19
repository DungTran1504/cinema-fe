import { applyDelta } from './apply';

const cur = { version: 5, seats: { a: { status: 'AVAILABLE', heldBy: null }, b: { status: 'SOLD', heldBy: null } } };

describe('applyDelta', () => {
  it('cũ hoặc trùng thì bỏ', () => {
    expect(applyDelta(cur, { version: 5, changes: [{ seatId: 'a', status: 'SOLD', heldBy: null }] }).kind).toBe('stale');
    expect(applyDelta(cur, { version: 3, changes: [] }).kind).toBe('stale');
  });

  it('nhảy cóc thì báo gap', () => {
    const r = applyDelta(cur, { version: 7, changes: [{ seatId: 'a', status: 'SOLD', heldBy: null }] });
    expect(r.kind).toBe('gap');
    expect(r.next).toBeUndefined();
  });

  it('đúng phiên bản kế tiếp thì áp lên object mới', () => {
    const r = applyDelta(cur, { version: 6, changes: [{ seatId: 'a', status: 'HELD', heldBy: 'ONLINE' }] });
    expect(r.kind).toBe('applied');
    expect(r.next!.version).toBe(6);
    expect(r.next!.seats['a']).toEqual({ status: 'HELD', heldBy: 'ONLINE' });
    expect(r.next!.seats['b']).toEqual({ status: 'SOLD', heldBy: null });
    expect(cur.seats.a.status).toBe('AVAILABLE');
    expect(cur.version).toBe(5);
    expect(r.next!.seats).not.toBe(cur.seats);
  });
});
