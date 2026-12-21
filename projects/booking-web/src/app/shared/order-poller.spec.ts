import { ApiError, OrderView } from '@cinema/api-client';
import { OrderPoller, PollTiming } from './order-poller';

const T: PollTiming = { poll: 2000, latePoll: 5000, late: 30_000 };
const ORDER = { id: 'o1', status: 'PENDING_PAYMENT' } as OrderView;
const handlers = () => ({ order: vi.fn(), denied: vi.fn(), late: vi.fn() });

describe('OrderPoller', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('hỏi ngay rồi mỗi 2 giây', async () => {
    const fetch = vi.fn().mockResolvedValue(ORDER);
    const on = handlers();
    new OrderPoller(fetch, T, on).start();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(on.order).toHaveBeenCalledWith(ORDER);
    await vi.advanceTimersByTimeAsync(1999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('không chồng lời gọi', async () => {
    const fetch = vi.fn(() => new Promise<OrderView>(() => undefined));
    new OrderPoller(fetch, T, handlers()).start();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sau 30 giây đổi lời và giãn ra 5 giây', async () => {
    const fetch = vi.fn().mockResolvedValue(ORDER);
    const on = handlers();
    new OrderPoller(fetch, T, on).start();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(on.late).toHaveBeenCalledTimes(1);
    const n = fetch.mock.calls.length;
    await vi.advanceTimersByTimeAsync(4999);
    expect(fetch.mock.calls.length).toBe(n);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetch.mock.calls.length).toBe(n + 1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(on.late).toHaveBeenCalledTimes(1);
  });

  it('lỗi mạng hỏi tiếp, 403 dừng', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new ApiError(0, 'NETWORK', 'mạng')).mockRejectedValueOnce(new ApiError(403, 'HOLD_FORBIDDEN', 'x'));
    const on = handlers();
    new OrderPoller(fetch, T, on).start();
    await vi.advanceTimersByTimeAsync(0);
    expect(on.denied).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2000);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(on.denied).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('pause rồi resume', async () => {
    const fetch = vi.fn().mockResolvedValue(ORDER);
    const p = new OrderPoller(fetch, T, handlers());
    p.start();
    await vi.advanceTimersByTimeAsync(0);
    p.pause();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetch).toHaveBeenCalledTimes(1);
    p.resume();
    await vi.advanceTimersByTimeAsync(0);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('stop bỏ kết quả về muộn', async () => {
    let resolve!: (o: OrderView) => void;
    const fetch = vi.fn(() => new Promise<OrderView>((r) => (resolve = r)));
    const on = handlers();
    const p = new OrderPoller(fetch, T, on);
    p.start();
    p.stop();
    resolve(ORDER);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(on.order).not.toHaveBeenCalled();
    expect(on.late).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
