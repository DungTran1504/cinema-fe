import { pollWhileVisible } from './poll';

let state: DocumentVisibilityState = 'visible';
const setVisibility = (v: DocumentVisibilityState) => {
  state = v;
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('pollWhileVisible', () => {
  let stop: () => void;
  const fn = vi.fn();

  beforeEach(() => {
    state = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    vi.useFakeTimers();
    fn.mockClear();
  });

  afterEach(() => {
    stop?.();
    vi.useRealTimers();
    Reflect.deleteProperty(document, 'visibilityState');
  });

  it('gọi theo nhịp, không gọi lần đầu', () => {
    stop = pollWhileVisible(fn, 15_000);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(14_999);
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_000);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('tab ẩn thì dừng, hiện lại gọi ngay', () => {
    stop = pollWhileVisible(fn, 15_000);
    setVisibility('hidden');
    vi.advanceTimersByTime(60_000);
    expect(fn).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(15_000);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it('mở lúc tab đang ẩn thì chờ tới khi hiện', () => {
    state = 'hidden';
    stop = pollWhileVisible(fn, 15_000);
    vi.advanceTimersByTime(60_000);
    expect(fn).not.toHaveBeenCalled();
    setVisibility('visible');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('ẩn hiện liên tiếp không tạo hai nhịp', () => {
    stop = pollWhileVisible(fn, 15_000);
    setVisibility('hidden');
    setVisibility('visible');
    setVisibility('visible');
    setVisibility('hidden');
    setVisibility('visible');
    expect(vi.getTimerCount()).toBe(1);
    fn.mockClear();
    vi.advanceTimersByTime(15_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('dừng thì không còn timer hay listener', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    stop = pollWhileVisible(fn, 15_000);
    expect(vi.getTimerCount()).toBe(1);
    stop();
    expect(vi.getTimerCount()).toBe(0);
    expect(add).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith(...add.mock.calls[0]);
    setVisibility('hidden');
    setVisibility('visible');
    expect(vi.getTimerCount()).toBe(0);
    expect(fn).not.toHaveBeenCalled();
    add.mockRestore();
    remove.mockRestore();
  });
});
