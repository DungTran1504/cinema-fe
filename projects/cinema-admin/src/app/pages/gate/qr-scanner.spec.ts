import { createEnvironmentInjector, EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { QR_DECODER, QrDecode, QrScanner } from './qr-scanner';

class FakeTrack extends EventTarget {
  live = true;
  stop = vi.fn(() => (this.live = false));
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((a, b) => ([resolve, reject] = [a, b]));
  return { promise, resolve, reject };
}

const settle = () => vi.advanceTimersByTimeAsync(0);
const denied = (name: string) => new DOMException('x', name);

let visibility: DocumentVisibilityState;
let scanner: QrScanner;
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  document.dispatchEvent(new Event('visibilitychange'));
};

function setup() {
  const tracks: FakeTrack[] = [];
  /** Số camera mở cùng lúc nhiều nhất từ đầu test. */
  let most = 0;
  const live = () => tracks.filter((t) => t.live).length;
  const open = () => {
    const track = new FakeTrack();
    tracks.push(track);
    most = Math.max(most, live());
    return { getTracks: () => [track] } as unknown as MediaStream;
  };
  const getUserMedia = vi.fn(async () => open());
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });

  const video = document.createElement('video');
  const play = vi.fn(async () => undefined);
  Object.defineProperties(video, {
    play: { value: play },
    readyState: { value: 4, writable: true },
    videoWidth: { value: 640 },
    videoHeight: { value: 360 },
    srcObject: { value: null, writable: true },
  });
  const pixels = new Uint8ClampedArray(4);
  const ctx = { drawImage: vi.fn(), getImageData: vi.fn(() => ({ data: pixels })) };
  const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as never);

  const decode = vi.fn<QrDecode>(() => 'T.ve1');
  const load = vi.fn(async () => decode);
  TestBed.configureTestingModule({ providers: [{ provide: QR_DECODER, useValue: load }] });
  const page = createEnvironmentInjector([QrScanner], TestBed.inject(EnvironmentInjector));
  scanner = page.get(QrScanner);
  const seen = vi.fn<(text: string) => void>();
  const start = () => scanner.start(video, seen);
  /** Số lần đọc trong 1,2 giây: một vòng đọc là 10. */
  const reads = async () => {
    seen.mockClear();
    await vi.advanceTimersByTimeAsync(1200);
    return seen.mock.calls.length;
  };
  return { page, scanner, tracks, live, most: () => most, open, getUserMedia, video, play, ctx, getContext, pixels, decode, load, seen, start, reads };
}

describe('QrScanner', () => {
  beforeEach(() => {
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    vi.useFakeTimers();
  });
  afterEach(() => {
    scanner.stop(); // không thì camera của test trước còn nghe visibilitychange
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, 'visibilityState');
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  it('mở camera sau, đọc hình vuông giữa khung mỗi 120 ms', async () => {
    const s = setup();
    await s.start();
    expect(s.scanner.state()).toBe('on');
    expect(s.getUserMedia).toHaveBeenCalledExactlyOnceWith({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    expect(s.video.srcObject).not.toBeNull();
    await vi.advanceTimersByTimeAsync(119);
    expect(s.seen).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(s.seen.mock.calls).toEqual([['T.ve1']]);
    expect(s.ctx.drawImage).toHaveBeenCalledWith(s.video, 140, 0, 360, 360, 0, 0, 480, 480);
    expect(s.decode).toHaveBeenCalledWith(s.pixels, 480, 480);
    expect(await s.reads()).toBe(10);
  });

  it('không thấy mã, chưa có hình thì không báo', async () => {
    const s = setup();
    await s.start();
    s.decode.mockReturnValue(null);
    expect(await s.reads()).toBe(0);
    expect(s.decode).toHaveBeenCalledTimes(10);
    (s.video as { readyState: number }).readyState = 1;
    expect(await s.reads()).toBe(0);
    expect(s.decode).toHaveBeenCalledTimes(10);
  });

  it('một khung lỗi không làm dừng vòng đọc', async () => {
    const s = setup();
    await s.start();
    s.decode.mockImplementationOnce(() => {
      throw new RangeError('khung hỏng');
    });
    expect(await s.reads()).toBe(9);
  });

  it('từ chối quyền', async () => {
    const s = setup();
    s.getUserMedia.mockRejectedValueOnce(denied('NotAllowedError'));
    await s.start();
    expect(s.scanner.state()).toBe('denied');
    // bật quyền rồi chạm thử lại
    await s.start();
    expect(s.scanner.state()).toBe('on');
  });

  it('không có camera', async () => {
    const s = setup();
    s.getUserMedia.mockRejectedValueOnce(denied('NotFoundError'));
    await s.start();
    expect(s.scanner.state()).toBe('none');
  });

  it('trang không chạy qua HTTPS', async () => {
    const s = setup();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    await s.start();
    expect(s.scanner.state()).toBe('insecure');
  });

  it('camera đang bị app khác dùng thì báo lỗi, chạm thử lại được', async () => {
    const s = setup();
    s.getUserMedia.mockRejectedValueOnce(denied('NotReadableError'));
    await s.start();
    expect(s.scanner.state()).toBe('error');
    await s.start();
    expect([s.scanner.state(), s.live(), await s.reads()]).toEqual(['on', 1, 10]);
  });

  it('trình duyệt chặn phát video không phải là từ chối quyền', async () => {
    const s = setup();
    s.play.mockRejectedValueOnce(denied('NotAllowedError'));
    await s.start();
    expect([s.scanner.state(), s.live()]).toEqual(['error', 0]);
  });

  it('không vẽ được khung hình thì báo lỗi, tắt camera', async () => {
    const s = setup();
    s.getContext.mockReturnValue(null);
    await s.start();
    expect([s.scanner.state(), s.live()]).toEqual(['error', 0]);
  });

  it('stop() trước khi getUserMedia xong thì track vẫn bị tắt', async () => {
    const s = setup();
    const ask = deferred<MediaStream>();
    s.getUserMedia.mockReturnValueOnce(ask.promise);
    const p = s.start();
    await settle();
    s.scanner.stop();
    ask.resolve(s.open());
    await p;
    await settle();
    expect(s.tracks.map((t) => t.live)).toEqual([false]);
    expect(s.video.srcObject).toBeNull();
    expect(await s.reads()).toBe(0);
  });

  it('stop() tắt camera và vòng đọc', async () => {
    const s = setup();
    await s.start();
    s.scanner.stop();
    expect([s.live(), s.video.srcObject, s.scanner.state()]).toEqual([0, null, 'starting']);
    expect(await s.reads()).toBe(0);
    setVisibility('hidden');
    setVisibility('visible');
    await settle();
    expect(s.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('stop() rồi start() lại nhanh chỉ còn một camera, một vòng đọc', async () => {
    const s = setup();
    const ask = deferred<MediaStream>();
    s.getUserMedia.mockReturnValueOnce(ask.promise);
    const all = [s.start()];
    await settle();
    for (let i = 0; i < 3; i++) {
      s.scanner.stop();
      all.push(s.start());
      await settle();
    }
    // lần xin đầu còn treo ở hộp hỏi quyền: chưa xin thêm
    expect(s.getUserMedia).toHaveBeenCalledTimes(1);
    ask.resolve(s.open());
    await Promise.all(all);
    expect(s.scanner.state()).toBe('on');
    expect([s.tracks.length, s.live(), s.most()]).toEqual([2, 1, 1]);
    expect(s.tracks[0].live).toBe(false);
    expect(await s.reads()).toBe(10);
  });

  it('start() hai lần liền khi đang bật', async () => {
    const s = setup();
    await s.start();
    await s.start();
    expect([s.tracks.map((t) => t.live), s.most(), await s.reads()]).toEqual([[false, true], 1, 10]);
  });

  it('tab ẩn thì tắt camera, hiện lại thì bật lại', async () => {
    const s = setup();
    await s.start();
    setVisibility('hidden');
    expect([s.live(), s.scanner.state(), await s.reads()]).toEqual([0, 'starting', 0]);
    setVisibility('visible');
    await settle();
    expect([s.live(), s.scanner.state(), await s.reads()]).toEqual([1, 'on', 10]);
  });

  it('ẩn hiện liên tiếp không ra hai camera, hai vòng đọc', async () => {
    const s = setup();
    await s.start();
    for (const v of ['hidden', 'visible', 'visible', 'hidden', 'visible', 'hidden', 'hidden', 'visible', 'visible'] as const) setVisibility(v);
    await settle();
    // đang bật mà lại báo hiện thì thôi
    setVisibility('visible');
    await settle();
    expect([s.live(), s.most(), s.scanner.state(), await s.reads()]).toEqual([1, 1, 'on', 10]);
    s.scanner.stop();
    expect(s.live()).toBe(0);
  });

  it('mở lúc tab đang ẩn thì chờ tới khi hiện', async () => {
    const s = setup();
    visibility = 'hidden';
    await s.start();
    expect([s.getUserMedia.mock.calls.length, s.scanner.state()]).toEqual([0, 'starting']);
    setVisibility('visible');
    await settle();
    expect(s.scanner.state()).toBe('on');
  });

  it('bật quyền ở cài đặt rồi quay lại tab thì tự mở', async () => {
    const s = setup();
    s.getUserMedia.mockRejectedValueOnce(denied('NotAllowedError'));
    await s.start();
    setVisibility('hidden');
    setVisibility('visible');
    await settle();
    expect(s.scanner.state()).toBe('on');
  });

  it('bộ giải mã tải chưa xong thì chưa báo là đang bật', async () => {
    const s = setup();
    const lib = deferred<typeof s.decode>();
    s.load.mockReturnValueOnce(lib.promise);
    const p = s.start();
    await settle();
    expect(s.scanner.state()).toBe('starting');
    lib.resolve(s.decode);
    await p;
    expect([s.scanner.state(), await s.reads()]).toEqual(['on', 10]);
  });

  it('bộ giải mã tải lỗi thì tắt camera, chạm là tải lại', async () => {
    const s = setup();
    s.load.mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'));
    await s.start();
    await settle();
    expect([s.scanner.state(), s.live(), s.video.srcObject]).toEqual(['error', 0, null]);
    await s.start();
    expect([s.load.mock.calls.length, s.scanner.state(), s.live(), await s.reads()]).toEqual([2, 'on', 1, 10]);
  });

  it('bộ giải mã tải quá 15 giây thì báo lỗi', async () => {
    const s = setup();
    s.load.mockReturnValueOnce(new Promise(() => undefined));
    const p = s.start();
    await vi.advanceTimersByTimeAsync(14_999);
    expect(s.scanner.state()).toBe('starting');
    await vi.advanceTimersByTimeAsync(1);
    await p;
    expect([s.scanner.state(), s.live()]).toEqual(['error', 0]);
  });

  it('người dùng chưa trả lời hộp hỏi quyền thì vẫn chờ', async () => {
    const s = setup();
    const ask = deferred<MediaStream>();
    s.getUserMedia.mockReturnValueOnce(ask.promise);
    const p = s.start();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(s.scanner.state()).toBe('starting');
    ask.resolve(s.open());
    await p;
    expect(s.scanner.state()).toBe('on');
  });

  it('camera bị rút hoặc bị thu quyền giữa chừng', async () => {
    const s = setup();
    await s.start();
    s.tracks[0].live = false;
    s.tracks[0].dispatchEvent(new Event('ended'));
    expect([s.scanner.state(), await s.reads()]).toEqual(['error', 0]);
    await s.start();
    // track cũ báo muộn không tắt camera mới
    s.tracks[0].dispatchEvent(new Event('ended'));
    expect([s.scanner.state(), await s.reads()]).toEqual(['on', 10]);
  });

  it('rời trang thì tắt hết và không mở lại', async () => {
    const s = setup();
    await s.start();
    s.page.destroy();
    expect([s.live(), await s.reads()]).toEqual([0, 0]);
    await s.start();
    setVisibility('hidden');
    setVisibility('visible');
    await settle();
    expect(s.getUserMedia).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
