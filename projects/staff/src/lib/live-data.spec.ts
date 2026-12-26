import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ApiError, networkError, ServerClock } from '@cinema/api-client';
import { LiveData } from './live-data';
import { SessionState, SessionStore } from './session.store';

const EVERY = 15_000;
/** 19:12 T7 12/12/2026 giờ VN. */
const NOW = Date.parse('2026-12-12T12:12:00Z');

let visibility: DocumentVisibilityState;
let onLine: boolean;
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  document.dispatchEvent(new Event('visibilitychange'));
};
const setOnLine = (v: boolean) => {
  onLine = v;
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};

const down = () => new ApiError(503, 'HTTP_503', 'Máy chủ không phản hồi');
const expired = () => new ApiError(401, 'SESSION_EXPIRED', 'Phiên đăng nhập đã hết hạn');
const forbidden = () => new ApiError(403, 'FORBIDDEN', 'Không có quyền');

let source: (key: string) => Promise<string>;
@Component({ template: '' })
class Page {
  readonly live = new LiveData<string>((key) => source(key), EVERY);
}

interface Call {
  key: string;
  ok(value: string): Promise<void>;
  fail(e: unknown): Promise<void>;
}

/** Cho promise và effect chạy hết. */
async function flush() {
  await vi.advanceTimersByTimeAsync(0);
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(0);
}

function setup() {
  const state = signal<SessionState>('in');
  TestBed.configureTestingModule({ providers: [{ provide: SessionStore, useValue: { state } }] });
  const calls: Call[] = [];
  let waiting = 0;
  let most = 0;
  source = (key: string) => {
    most = Math.max(most, ++waiting);
    return new Promise<string>((ok, no) => {
      const settle = async (done: () => void) => {
        waiting--;
        done();
        await flush();
      };
      calls.push({ key, ok: (v) => settle(() => ok(v)), fail: (e) => settle(() => no(e)) });
    });
  };
  const page = TestBed.createComponent(Page);
  const live = page.componentInstance.live;
  TestBed.tick();
  const last = () => calls[calls.length - 1];
  /** Tới nhịp hỏi kế tiếp. */
  const beat = () => vi.advanceTimersByTimeAsync(EVERY);
  const beatFail = async (e: unknown = down()) => {
    await beat();
    await last().fail(e);
  };
  const boot = async (key = 'c1|2026-12-12', value = 'bản 1') => {
    live.open(key);
    await last().ok(value);
  };
  const now = () => [live.status(), live.data()];
  return { live, page, state, calls, last, beat, beatFail, boot, now, most: () => most };
}

describe('LiveData', () => {
  beforeEach(() => {
    [visibility, onLine] = ['visible', true];
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => onLine });
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'visibilityState');
    Reflect.deleteProperty(navigator, 'onLine');
  });

  it('tải ngay khi mở, rồi hỏi lại theo nhịp; at là giờ server lúc nhận', async () => {
    const { live, calls, last, beat, now } = setup();
    // máy chạy chậm 20 phút
    TestBed.inject(ServerClock).observe(new Date(NOW + 20 * 60_000).toUTCString());
    live.open('c1|2026-12-12');
    expect([...now(), live.at(), live.error()]).toEqual(['loading', undefined, undefined, undefined]);
    expect(calls.map((c) => c.key)).toEqual(['c1|2026-12-12']);
    await last().ok('bản 1');
    expect([...now(), live.at()]).toEqual(['ready', 'bản 1', NOW + 20 * 60_000]);
    await beat();
    expect(calls).toHaveLength(2);
    // đang hỏi lại vẫn là ready, trang không nháy khung xương
    expect(now()).toEqual(['ready', 'bản 1']);
    await last().ok('bản 2');
    expect([...now(), live.at()]).toEqual(['ready', 'bản 2', NOW + 20 * 60_000 + EVERY]);
  });

  it('chưa mở khóa nào thì không hỏi', async () => {
    const { live, calls, beat } = setup();
    await beat();
    await live.reload();
    setOnLine(true);
    expect(calls).toHaveLength(0);
  });

  it('phản hồi của khóa cũ bị bỏ', async () => {
    const { live, calls, now } = setup();
    // bấm nhanh A → B → A khi mạng chậm
    live.open('A');
    live.open('B');
    live.open('A');
    expect(calls.map((c) => c.key)).toEqual(['A', 'B', 'A']);
    await calls[1].ok('của B');
    expect(now()).toEqual(['loading', undefined]);
    await calls[2].ok('A mới');
    await calls[0].ok('A cũ');
    expect(now()).toEqual(['ready', 'A mới']);
  });

  it('lỗi của khóa cũ cũng bị bỏ', async () => {
    const { live, calls, now } = setup();
    live.open('A');
    live.open('B');
    await calls[0].fail(forbidden());
    expect([...now(), live.error()]).toEqual(['loading', undefined, undefined]);
    await calls[1].ok('của B');
    expect(now()).toEqual(['ready', 'của B']);
  });

  it('đổi khóa thì bỏ dữ liệu cũ, mở lại đúng khóa đang xem thì giữ', async () => {
    const { live, calls, boot, now } = setup();
    await boot('A', 'của A');
    live.open('A');
    expect([calls.length, ...now()]).toEqual([2, 'ready', 'của A']);
    live.open('B');
    expect([...now(), live.at()]).toEqual(['loading', undefined, undefined]);
  });

  it('hỏi lại lỗi giữ dữ liệu', async () => {
    const { live, beat, beatFail, last, boot, now } = setup();
    await boot();
    await beatFail();
    expect(now()).toEqual(['stale', 'bản 1']);
    expect([live.error()?.status, live.at()]).toEqual([503, NOW]);
    await beatFail();
    expect(now()).toEqual(['stale', 'bản 1']);
    // navigator.onLine vẫn true nhưng server chết
    await beatFail();
    expect(now()).toEqual(['offline', 'bản 1']);
    await beatFail();
    expect(now()).toEqual(['offline', 'bản 1']);
    await beat();
    await last().ok('bản 2');
    expect([...now(), live.error(), live.at()]).toEqual(['ready', 'bản 2', undefined, NOW + 5 * EVERY]);
    // đếm lại từ đầu
    await beatFail();
    expect(now()).toEqual(['stale', 'bản 2']);
  });

  it('trình duyệt báo mất mạng thì lỗi đầu tiên đã là offline', async () => {
    const { beatFail, boot, now } = setup();
    await boot();
    onLine = false;
    await beatFail(networkError());
    expect(now()).toEqual(['offline', 'bản 1']);
  });

  it('vừa rớt mạng thì hỏi ngay, không đợi tới nhịp', async () => {
    const { calls, last, boot, now } = setup();
    await boot();
    setOnLine(false);
    expect(calls).toHaveLength(2);
    await last().fail(networkError());
    expect(now()).toEqual(['offline', 'bản 1']);
  });

  it('có mạng lại hỏi ngay', async () => {
    const { calls, last, beatFail, boot, now } = setup();
    await boot();
    onLine = false;
    await beatFail(networkError());
    setOnLine(true);
    expect(calls).toHaveLength(3);
    await last().ok('bản 2');
    expect(now()).toEqual(['ready', 'bản 2']);
  });

  it('403 bỏ dữ liệu', async () => {
    const { live, beatFail, boot, now } = setup();
    await boot();
    onLine = false;
    await beatFail(forbidden());
    expect([...now(), live.at(), live.error()?.status]).toEqual(['error', undefined, undefined, 403]);
  });

  it('hết phiên giữ dữ liệu, không tính là mất mạng; đăng nhập lại thì hỏi ngay', async () => {
    const { live, state, calls, last, beatFail, boot, now } = setup();
    await boot();
    state.set('expired');
    for (let i = 0; i < 4; i++) await beatFail(expired());
    expect([...now(), live.error()?.status]).toEqual(['stale', 'bản 1', 401]);
    expect(calls).toHaveLength(5);
    // tab khác đã đăng nhập: hộp thoại đóng, vẫn ở trang này
    state.set('in');
    await flush();
    expect(calls).toHaveLength(6);
    await last().ok('bản 2');
    expect(now()).toEqual(['ready', 'bản 2']);
  });

  it('phiên đổi trạng thái mà lỗi không phải 401 thì không hỏi thêm', async () => {
    const { state, calls, beatFail, boot } = setup();
    await boot();
    await beatFail();
    state.set('expired');
    await flush();
    state.set('in');
    await flush();
    expect(calls).toHaveLength(2);
  });

  it('lần đầu lỗi', async () => {
    const { live, last, beatFail, now } = setup();
    live.open('A');
    await last().fail(down());
    expect([...now(), live.error()?.status, live.at()]).toEqual(['error', undefined, 503, undefined]);
    // nhịp tự hỏi không làm nháy khung xương
    await beatFail();
    expect(now()).toEqual(['error', undefined]);
    // bấm Thử lại thì hiện đang tải
    void live.reload();
    expect(now()).toEqual(['loading', undefined]);
    await last().ok('bản 1');
    expect(now()).toEqual(['ready', 'bản 1']);
  });

  it('lần đầu đã mất mạng', async () => {
    const { live, last, now } = setup();
    onLine = false;
    live.open('A');
    await last().fail(networkError());
    expect(now()).toEqual(['offline', undefined]);
  });

  it('lần đầu đã 401: báo lỗi, không tự hỏi dồn khi phiên vẫn còn', async () => {
    const { live, calls, last, now } = setup();
    live.open('A');
    await last().fail(expired());
    expect([...now(), calls.length]).toEqual(['error', undefined, 1]);
  });

  it('nhịp tới lúc còn đang chờ thì không gửi chồng', async () => {
    const { live, calls, last, beat, boot } = setup();
    await boot();
    await vi.advanceTimersByTimeAsync(EVERY - 5000);
    void live.reload();
    await beat();
    expect(calls).toHaveLength(2);
    await last().ok('bản 2');
    await beat();
    expect(calls).toHaveLength(3);
  });

  it('reload() lúc nhịp đang chạy: chờ xong rồi hỏi thêm đúng một lượt, bản cũ không đè', async () => {
    const { live, calls, last, beat, boot, now, most } = setup();
    await boot();
    await beat();
    const done: string[] = [];
    // vừa lưu xong: lượt đang chạy có thể đã đọc trước lúc lưu
    void live.reload().then(() => done.push(live.data()!));
    void live.reload().then(() => done.push(live.data()!));
    expect(calls).toHaveLength(2);
    await calls[1].ok('trước khi lưu');
    expect([calls.length, done]).toEqual([3, []]);
    await last().ok('sau khi lưu');
    expect(done).toEqual(['sau khi lưu', 'sau khi lưu']);
    expect(now()).toEqual(['ready', 'sau khi lưu']);
    expect(most()).toBe(1);
  });

  describe('patch()', () => {
    it('hiện ngay; lượt đang chạy có thể đã đọc trước lúc ghi nên bị bỏ, đọc lại lỗi thì giữ bản đã sửa', async () => {
      const { live, calls, last, beat, boot, now } = setup();
      await boot();
      await beat();
      let done = false;
      void live.reload().then(() => (done = true));
      live.patch((v) => `${v} đã sửa`);
      expect(now()).toEqual(['ready', 'bản 1 đã sửa']);
      await flush();
      expect(done).toBe(true);
      await calls[1].ok('bản đọc trước lúc ghi');
      expect([...now(), calls.length]).toEqual(['ready', 'bản 1 đã sửa', 2]);
      void live.reload();
      await last().fail(down());
      expect([...now(), calls.length]).toEqual(['stale', 'bản 1 đã sửa', 3]);
      await beat();
      await last().ok('bản 2');
      expect(now()).toEqual(['ready', 'bản 2']);
    });

    it('chưa có dữ liệu thì thôi, lượt đang tải vẫn chạy', async () => {
      const { live, last, now } = setup();
      live.open('A');
      live.patch(() => 'sửa');
      expect(now()).toEqual(['loading', undefined]);
      await last().ok('bản 1');
      expect(now()).toEqual(['ready', 'bản 1']);
    });
  });

  it('reload() lỗi thì không ném', async () => {
    const { live, last, boot, now } = setup();
    await boot();
    const done = live.reload();
    await last().fail(down());
    await expect(done).resolves.toBeUndefined();
    expect(now()).toEqual(['stale', 'bản 1']);
  });

  it('đổi khóa lúc reload() còn chờ: người gọi không bị treo, không hỏi thêm cho khóa cũ', async () => {
    const { live, calls, beat, boot } = setup();
    await boot('A');
    await beat();
    let done = false;
    void live.reload().then(() => (done = true));
    live.open('B');
    await flush();
    expect(done).toBe(true);
    await calls[1].ok('của A');
    expect(calls.map((c) => c.key)).toEqual(['A', 'A', 'B']);
  });

  it('server treo quá 15 giây coi như mất mạng, phản hồi muộn bị bỏ', async () => {
    const { live, calls, last, beat, boot, now } = setup();
    await boot();
    await beat();
    const slow = last();
    await vi.advanceTimersByTimeAsync(15_000);
    expect([...now(), live.error()?.code]).toEqual(['stale', 'bản 1', 'NETWORK']);
    await beat();
    expect(calls.length).toBeGreaterThan(2);
    await last().ok('bản 2');
    await slow.ok('về muộn');
    expect(now()).toEqual(['ready', 'bản 2']);
  });

  it('tab ẩn thì dừng, kể cả khi mạng chập chờn; hiện lại hỏi đúng một lượt', async () => {
    const { calls, last, beat, boot, now } = setup();
    await boot();
    setVisibility('hidden');
    await beat();
    setOnLine(false);
    setOnLine(true);
    await beat();
    expect(calls).toHaveLength(1);
    setVisibility('visible');
    expect(calls).toHaveLength(2);
    await last().ok('bản 2');
    expect(now()).toEqual(['ready', 'bản 2']);
    await beat();
    expect(calls).toHaveLength(3);
  });

  it('rời trang thì dừng', async () => {
    const { live, page, state, calls, last, beat, beatFail, boot, now } = setup();
    await boot();
    await beatFail(expired());
    await beat();
    void live.reload();
    page.destroy();
    await flush();
    expect(vi.getTimerCount()).toBe(0);
    await last().ok('về muộn');
    await beat();
    setOnLine(true);
    setVisibility('hidden');
    setVisibility('visible');
    state.set('expired');
    state.set('in');
    await flush();
    expect(calls).toHaveLength(3);
    expect(now()).toEqual(['stale', 'bản 1']);
  });
});
