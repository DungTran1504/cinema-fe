import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ToastService } from '@cinema/ui';
import { App } from '../app';
import { appConfig } from '../app.config';
import { REDIRECT } from '../shared/redirect';

@Component({ selector: 'app-seen-page', template: 'Màn đang xem' })
class SeenPage {}

const CHROME = 'Failed to fetch dynamically imported module: http://localhost/chunk-A.js';
const MESSAGE = 'Chưa mở được trang này. Bạn kiểm tra mạng rồi bấm lại, hoặc tải lại trang nhé.';
const PAY = '/suat/1/thanh-toan';

describe('không tải được mã của màn', () => {
  let error: Error;
  let loaded: () => void;
  const redirect = vi.fn<(url: string) => void>();
  const probe = vi.fn<typeof fetch>();

  function app() {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [...appConfig.providers, provideHttpClientTesting(), provideLocationMocks(), { provide: REDIRECT, useValue: redirect }],
    });
    const router = TestBed.inject(Router);
    const broken = () => Promise.reject(error);
    router.resetConfig([
      { path: '', component: SeenPage },
      { path: 'dang-xem', component: SeenPage },
      { path: 'tai-cham', loadComponent: () => new Promise<typeof SeenPage>((ok) => (loaded = () => ok(SeenPage))) },
      { path: 'rap-tam-ngung', loadComponent: broken },
      { path: 'suat/:id/thanh-toan', loadComponent: broken },
      { path: 've', loadComponent: broken },
    ]);
    const f = TestBed.createComponent(App);
    const el = f.nativeElement as HTMLElement;
    const start = (url: string, skipLocationChange = false) =>
      router.navigateByUrl(url, { skipLocationChange }).then(
        () => null,
        (e: Error) => e,
      );
    const go = async (url: string, skipLocationChange = false) => {
      const failed = await start(url, skipLocationChange);
      // Chờ lượt hỏi thử máy chủ xong
      await new Promise((r) => setTimeout(r));
      await f.whenStable();
      return failed;
    };
    return { start, go, toast: () => el.querySelector('.cb-toast')?.textContent ?? null, toasts: () => TestBed.inject(ToastService).toasts() };
  }

  beforeEach(() => {
    error = new TypeError(CHROME);
    redirect.mockReset();
    probe.mockReset();
    probe.mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', probe);
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('mất chunk sau khi thay bản: tải lại đúng địa chỉ, một lần', async () => {
    const { go, toast } = app();
    await go('/dang-xem');
    await go(PAY);
    expect(redirect.mock.calls).toEqual([[PAY]]);
    expect(toast()).toBeNull();
    await go(PAY);
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(toast()).toContain(MESSAGE);
  });

  it('quá 60 giây hoặc sang địa chỉ khác thì được tải lại nữa', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    const { go } = app();
    await go(PAY);
    now.mockReturnValue(1_059_999);
    await go(PAY);
    expect(redirect).toHaveBeenCalledTimes(1);
    now.mockReturnValue(1_060_000);
    await go(PAY);
    await go('/ve');
    expect(redirect.mock.calls).toEqual([[PAY], [PAY], ['/ve']]);
  });

  it('mất mạng thì báo, không tải lại', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { go, toast } = app();
    await go(PAY);
    expect(probe).not.toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(toast()).toContain(MESSAGE);
  });

  it.each([
    ['/dang-xem', '/dang-xem'],
    ['/', '/'],
    ['/dang-xem?ngay=2026-12-31', '/dang-xem?ngay=2026-12-31'],
  ])('chuyển trang giữ nguyên địa chỉ (đang ở %s): tải lại địa chỉ đang hiện', async (at, expected) => {
    const { go } = app();
    await go(at);
    await go('/rap-tam-ngung', true);
    expect(redirect.mock.calls).toEqual([[expected]]);
  });

  it('hỏi thử máy chủ rồi mới tải lại', async () => {
    const { go } = app();
    await go(PAY);
    expect(probe).toHaveBeenCalledWith('/', expect.objectContaining({ method: 'HEAD', cache: 'no-store' }));
    expect(redirect).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['lỗi mạng', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['máy chủ trả 503', () => Promise.resolve(new Response(null, { status: 503 }))],
  ])('hỏi thử không được (%s): ở lại và báo, không ghi cb-reload', async (_name, answer) => {
    probe.mockImplementation(answer);
    const { go, toast } = app();
    await go(PAY);
    expect(redirect).not.toHaveBeenCalled();
    expect(toast()).toContain(MESSAGE);
    expect(sessionStorage.getItem('cb-reload')).toBeNull();
  });

  it('hỏi thử quá 5 giây thì thôi', async () => {
    probe.mockImplementation((_url, init) => new Promise((_ok, fail) => init!.signal!.addEventListener('abort', () => fail(new DOMException('', 'AbortError')))));
    vi.useFakeTimers();
    const { start, toasts } = app();
    void start(PAY);
    await vi.advanceTimersByTimeAsync(4900);
    expect(toasts()).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    expect(toasts().map((t) => t.message)).toEqual([MESSAGE]);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('đang hỏi thử mà khách đã sang màn khác thì không kéo đi', async () => {
    let answer!: (r: Response) => void;
    probe.mockImplementation(() => new Promise((ok) => (answer = ok)));
    const { go, toast } = app();
    await go(PAY);
    await go('/dang-xem');
    answer(new Response(null, { status: 200 }));
    await go('/dang-xem');
    expect(redirect).not.toHaveBeenCalled();
    expect(toast()).toBeNull();
    expect(sessionStorage.getItem('cb-reload')).toBeNull();
  });

  it('đang hỏi thử mà khách bấm sang màn khác đang tải dở thì không kéo ngược', async () => {
    let answer!: (r: Response) => void;
    probe.mockImplementation(() => new Promise((ok) => (answer = ok)));
    const { start, go, toast } = app();
    await go('/dang-xem');
    await go(PAY);
    const slow = start('/tai-cham');
    await new Promise((r) => setTimeout(r));
    answer(new Response(null, { status: 200 }));
    await new Promise((r) => setTimeout(r));
    expect(redirect).not.toHaveBeenCalled();
    expect(toast()).toBeNull();
    loaded();
    expect(await slow).toBeNull();
  });

  it('đang hỏi thử mà chỉ đổi tham số trên màn cũ thì vẫn tải lại', async () => {
    let answer!: (r: Response) => void;
    probe.mockImplementation(() => new Promise((ok) => (answer = ok)));
    const { go } = app();
    await go('/dang-xem');
    await go(PAY);
    await go('/dang-xem?ngay=2026-12-28');
    answer(new Response(null, { status: 200 }));
    await go('/dang-xem?ngay=2026-12-28');
    expect(redirect.mock.calls).toEqual([[PAY]]);
  });

  it('chưa có màn nào hiện thì thông báo không tự tắt', async () => {
    probe.mockRejectedValue(new TypeError('Failed to fetch'));
    const { go, toasts } = app();
    await go(PAY);
    expect(toasts().map((t) => t.duration)).toEqual([0]);
    await go('/dang-xem');
    await go(PAY);
    expect(toasts().map((t) => t.duration)).toEqual([0, undefined]);
  });

  it('lỗi khác thì không đụng', async () => {
    error = new Error('hỏng');
    const { go, toast } = app();
    expect((await go(PAY))?.message).toBe('hỏng');
    expect(redirect).not.toHaveBeenCalled();
    expect(toast()).toBeNull();
  });

  it.each(['getItem', 'setItem'] as const)('sessionStorage bị chặn thì chỉ báo (%s)', async (method) => {
    const blocked = vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError');
    });
    const { go, toast } = app();
    await go(PAY);
    expect(blocked).toHaveBeenCalled();
    expect(redirect).not.toHaveBeenCalled();
    expect(toast()).toContain(MESSAGE);
  });
});
