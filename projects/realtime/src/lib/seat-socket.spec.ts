import { TestBed } from '@angular/core/testing';
import { SEAT_SOCKET_URL, SeatSocket, WEB_SOCKET_FACTORY } from './seat-socket';

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(s: string) {
    this.sent.push(s);
  }
  close() {
    this.closed = true;
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  message(o: unknown) {
    this.onmessage?.({ data: JSON.stringify(o) });
  }
  serverClose() {
    this.readyState = 3;
    this.onclose?.();
  }
  count(o: unknown) {
    return this.sent.filter((s) => s === JSON.stringify(o)).length;
  }
}

const SUB = { type: 'subscribe', showtimeId: 's1' };

const snapshot = (version: number, status = 'AVAILABLE') => ({
  type: 'snapshot',
  showtimeId: 's1',
  version,
  salesStatus: 'OPEN',
  salesCloseAt: null,
  startsAt: '2026-12-20T12:30:00Z',
  movieTitle: 'Phim',
  cinemaName: 'Rạp',
  roomName: 'Phòng 1',
  rows: 1,
  cols: 1,
  rowLabels: ['A'],
  seats: [{ seatId: 'a', label: 'A1', type: 'NORMAL', price: 75000, status, heldBy: null, row: 0, col: 0, span: 1 }],
});

const delta = (version: number, status: string) => ({
  type: 'delta',
  showtimeId: 's1',
  version,
  changes: [{ seatId: 'a', status, heldBy: null }],
  publishedAt: '2026-12-20T12:00:00Z',
});

describe('SeatSocket', () => {
  beforeEach(() => {
    FakeSocket.all = [];
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(1);
    TestBed.configureTestingModule({
      providers: [
        { provide: SEAT_SOCKET_URL, useValue: 'ws://may/ws' },
        { provide: WEB_SOCKET_FACTORY, useValue: (url: string) => new FakeSocket(url) as unknown as WebSocket },
      ],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const start = () => {
    const feed = TestBed.inject(SeatSocket).watch('s1');
    const ws = () => FakeSocket.all[FakeSocket.all.length - 1];
    return { feed, ws };
  };

  it('mở xong thì subscribe', () => {
    const { feed, ws } = start();
    expect(FakeSocket.all.length).toBe(1);
    expect(ws().url).toBe('ws://may/ws');
    ws().open();
    expect(ws().count(SUB)).toBe(1);
    expect(feed.connection()).not.toBe('live');
  });

  it('snapshot rồi delta', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(snapshot(5));
    expect(feed.connection()).toBe('live');
    expect(feed.version()).toBe(5);
    expect(feed.snapshot()!.roomName).toBe('Phòng 1');
    expect(feed.seats()['a'].status).toBe('AVAILABLE');
    ws().message(delta(6, 'SOLD'));
    expect(feed.seats()['a'].status).toBe('SOLD');
    expect(feed.version()).toBe(6);
  });

  it('delta trùng bị bỏ', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(snapshot(5));
    ws().message(delta(6, 'SOLD'));
    ws().message(delta(6, 'AVAILABLE'));
    expect(feed.seats()['a'].status).toBe('SOLD');
  });

  it('delta nhảy cóc thì xin snapshot', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(snapshot(5));
    ws().message(delta(9, 'SOLD'));
    expect(ws().count(SUB)).toBe(2);
    expect(feed.seats()['a'].status).toBe('AVAILABLE');
    expect(feed.version()).toBe(5);
  });

  it('delta trước snapshot thì chờ', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(delta(1, 'SOLD'));
    expect(feed.seats()).toEqual({});
  });

  it('ping và đồng bộ định kỳ', () => {
    const { ws } = start();
    ws().open();
    vi.advanceTimersByTime(25_000);
    expect(ws().count({ type: 'ping' })).toBe(1);
    expect(ws().count(SUB)).toBe(1);
    vi.advanceTimersByTime(5_000);
    expect(ws().count(SUB)).toBe(2);
  });

  it('server bảo reconnect', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(snapshot(5));
    ws().message({ type: 'reconnect' });
    expect(feed.connection()).toBe('reconnecting');
    ws().serverClose();
    expect(feed.connection()).toBe('reconnecting');
    vi.advanceTimersByTime(499);
    expect(FakeSocket.all.length).toBe(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all.length).toBe(2);
    ws().open();
    expect(ws().count(SUB)).toBe(1);
    ws().message(snapshot(8));
    expect(feed.connection()).toBe('live');
  });

  it('giãn cách tăng dần', () => {
    const { ws } = start();
    ws().serverClose();
    vi.advanceTimersByTime(500);
    expect(FakeSocket.all.length).toBe(2);
    ws().serverClose();
    vi.advanceTimersByTime(999);
    expect(FakeSocket.all.length).toBe(2);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all.length).toBe(3);
    ws().serverClose();
    vi.advanceTimersByTime(1999);
    expect(FakeSocket.all.length).toBe(3);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all.length).toBe(4);
  });

  it('mất mạng rồi có mạng lại', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(snapshot(5));
    window.dispatchEvent(new Event('offline'));
    expect(feed.connection()).toBe('offline');
    ws().serverClose();
    expect(feed.connection()).toBe('offline');
    window.dispatchEvent(new Event('online'));
    expect(FakeSocket.all.length).toBe(2);
  });

  it('lỗi từ server ghi vào feed chưa có snapshot', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message({ type: 'error', code: 'NOT_FOUND' });
    expect(feed.error()).toBe('NOT_FOUND');
  });

  it('close feed', () => {
    const { feed, ws } = start();
    ws().open();
    feed.close();
    expect(ws().count({ type: 'unsubscribe', showtimeId: 's1' })).toBe(1);
    expect(ws().closed).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all.length).toBe(1);
    expect(ws().count({ type: 'ping' })).toBe(0);
  });

  it('nhiều delta nhảy cóc chỉ xin snapshot một lần', () => {
    const { ws } = start();
    ws().open();
    ws().message(snapshot(5));
    ws().message(delta(9, 'SOLD'));
    ws().message(delta(10, 'SOLD'));
    ws().message(delta(11, 'SOLD'));
    expect(ws().count(SUB)).toBe(2);
    ws().message(snapshot(11));
    ws().message(delta(13, 'SOLD'));
    expect(ws().count(SUB)).toBe(3);
  });

  it('kết nối chết (không trả lời ping) thì nối lại', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(snapshot(5));
    vi.advanceTimersByTime(25_000);
    expect(ws().count({ type: 'ping' })).toBe(1);
    vi.advanceTimersByTime(9_999);
    expect(feed.connection()).toBe('live');
    vi.advanceTimersByTime(1);
    expect(feed.connection()).toBe('reconnecting');
    expect(ws().closed).toBe(true);
    vi.advanceTimersByTime(500);
    expect(FakeSocket.all.length).toBe(2);
  });

  it('có pong thì vẫn live', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(snapshot(5));
    vi.advanceTimersByTime(25_000);
    ws().message({ type: 'pong' });
    vi.advanceTimersByTime(20_000);
    expect(feed.connection()).toBe('live');
    expect(FakeSocket.all.length).toBe(1);
  });

  it('có tin nhắn sau sự kiện offline giả thì về live', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(snapshot(5));
    window.dispatchEvent(new Event('offline'));
    expect(feed.connection()).toBe('offline');
    ws().message({ type: 'pong' });
    expect(feed.connection()).toBe('live');
  });

  it('lỗi gắn đúng suất theo thứ tự subscribe', () => {
    const svc = TestBed.inject(SeatSocket);
    const f1 = svc.watch('s1');
    const f2 = svc.watch('s2');
    const ws = FakeSocket.all[0];
    ws.open();
    // Server trả lời lần lượt: subscribe s1 lỗi, subscribe s2 có snapshot.
    ws.message({ type: 'error', code: 'NOT_FOUND' });
    expect(f1.error()).toBe('NOT_FOUND');
    expect(f2.error()).toBeNull();
    ws.message({ ...snapshot(3), showtimeId: 's2' });
    expect(f2.connection()).toBe('live');
    expect(f1.error()).toBe('NOT_FOUND');
  });

  it('xin lại snapshot bị lỗi thì báo đang kết nối lại tới lần đồng bộ sau', () => {
    const { feed, ws } = start();
    ws().open();
    ws().message(snapshot(5));
    feed.resync();
    ws().message({ type: 'error', code: 'UNAVAILABLE' });
    expect(feed.connection()).toBe('reconnecting');
    expect(feed.error()).toBe('UNAVAILABLE');
    vi.advanceTimersByTime(30_000);
    expect(ws().count(SUB)).toBe(3);
    ws().message(snapshot(6));
    expect(feed.connection()).toBe('live');
    expect(feed.error()).toBeNull();
  });

  it('resync sau close không subscribe', () => {
    const svc = TestBed.inject(SeatSocket);
    const f1 = svc.watch('s1');
    svc.watch('s2');
    const ws = FakeSocket.all[0];
    ws.open();
    f1.close();
    f1.resync();
    expect(ws.count(SUB)).toBe(1);
  });

  it('tạo WebSocket ném lỗi thì thử lại sau', () => {
    let fail = true;
    TestBed.overrideProvider(WEB_SOCKET_FACTORY, {
      useValue: (url: string) => {
        if (fail) throw new Error('SecurityError');
        return new FakeSocket(url) as unknown as WebSocket;
      },
    });
    const svc = TestBed.inject(SeatSocket);
    const feed = svc.watch('s1');
    expect(feed.connection()).toBe('reconnecting');
    fail = false;
    vi.advanceTimersByTime(500);
    expect(FakeSocket.all.length).toBe(1);
  });

  it('đóng hết rồi mở lại thì giãn cách tính lại từ đầu', () => {
    const svc = TestBed.inject(SeatSocket);
    const f1 = svc.watch('s1');
    FakeSocket.all[0].serverClose();
    vi.advanceTimersByTime(500);
    FakeSocket.all[1].serverClose();
    vi.advanceTimersByTime(1000);
    FakeSocket.all[2].serverClose();
    f1.close();
    svc.watch('s1');
    expect(FakeSocket.all.length).toBe(4);
    FakeSocket.all[3].serverClose();
    vi.advanceTimersByTime(500);
    expect(FakeSocket.all.length).toBe(5);
  });
});
