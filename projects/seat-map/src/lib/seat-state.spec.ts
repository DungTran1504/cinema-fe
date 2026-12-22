import { liveFromSnapshot, pricesOf, seatState, shownConnection } from './seat-state';

const none: ReadonlySet<string> = new Set();

describe('seat-state', () => {
  it('liveFromSnapshot lấy status + heldBy theo seatId', () => {
    const live = liveFromSnapshot({
      seats: [
        { seatId: 'a1', status: 'AVAILABLE', heldBy: null },
        { seatId: 'a2', status: 'HELD', heldBy: 'ONLINE' },
      ],
    });
    expect(live).toEqual({ a1: { status: 'AVAILABLE', heldBy: null }, a2: { status: 'HELD', heldBy: 'ONLINE' } });
  });

  it('realtime báo ghế của tôi HELD/ONLINE thì vẫn là của tôi', () => {
    const st = seatState({ a1: { status: 'HELD', heldBy: 'ONLINE' } }, new Set(['a1']), none);
    expect(st['a1']).toBe('mine');
  });

  it('ghế vừa 409: base còn trống thì là đang giữ, base đã bán thì theo base', () => {
    const base = {
      a1: { status: 'AVAILABLE', heldBy: null },
      a2: { status: 'SOLD', heldBy: null },
    };
    const st = seatState(base, none, new Set(['a1', 'a2', 'zz']));
    expect(st['a1']).toEqual({ status: 'held', heldBy: 'online' });
    expect(st['a2']).toBe('sold');
    // chưa có trong base (snapshot chưa về) cũng coi như đang giữ
    expect(st['zz']).toEqual({ status: 'held', heldBy: 'online' });
  });

  it('PENDING_PAYMENT là đang giữ; còn lại ánh xạ theo base', () => {
    const st = seatState(
      {
        a1: { status: 'PENDING_PAYMENT', heldBy: 'ONLINE' },
        a2: { status: 'PENDING_PAYMENT', heldBy: null },
        a3: { status: 'HELD', heldBy: 'COUNTER' },
        a4: { status: 'AVAILABLE', heldBy: null },
        a5: { status: 'BLOCKED', heldBy: null },
      },
      none,
      none,
    );
    expect(st).toEqual({
      a1: { status: 'held', heldBy: 'online' },
      a2: 'held',
      a3: { status: 'held', heldBy: 'counter' },
      a4: 'available',
      a5: 'blocked',
    });
  });

  it('shownConnection: có WS theo kết nối; chưa có WS thì ân hạn 5 giây', () => {
    expect(shownConnection('reconnecting', true, false)).toBe('reconnecting');
    expect(shownConnection('offline', false, false)).toBe('offline');
    expect(shownConnection('reconnecting', false, false)).toBe('live');
    expect(shownConnection('reconnecting', false, true)).toBe('reconnecting');
  });

  it('pricesOf đổi khoá backend sang loại ghế, thiếu thì 0', () => {
    expect(pricesOf({ NORMAL: 75000, VIP: 95000, COUPLE: 180000 })).toEqual({ standard: 75000, vip: 95000, couple: 180000 });
    expect(pricesOf({ NORMAL: 75000 })).toEqual({ standard: 75000, vip: 0, couple: 0 });
  });
});
