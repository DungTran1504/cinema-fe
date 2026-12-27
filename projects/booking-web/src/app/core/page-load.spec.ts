import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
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
  const redirect = vi.fn<(url: string) => void>();

  function app() {
    TestBed.configureTestingModule({
      imports: [App],
      providers: [...appConfig.providers, provideHttpClientTesting(), provideLocationMocks(), { provide: REDIRECT, useValue: redirect }],
    });
    const router = TestBed.inject(Router);
    const broken = () => Promise.reject(error);
    router.resetConfig([
      { path: 'dang-xem', component: SeenPage },
      { path: 'suat/:id/thanh-toan', loadComponent: broken },
      { path: 've', loadComponent: broken },
    ]);
    const f = TestBed.createComponent(App);
    const el = f.nativeElement as HTMLElement;
    const go = async (url: string) => {
      const failed = await router.navigateByUrl(url).then(
        () => null,
        (e: Error) => e,
      );
      await f.whenStable();
      return failed;
    };
    return { go, toast: () => el.querySelector('.cb-toast')?.textContent ?? null };
  }

  beforeEach(() => {
    error = new TypeError(CHROME);
    redirect.mockReset();
    sessionStorage.clear();
  });
  afterEach(() => vi.restoreAllMocks());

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
    expect(redirect).not.toHaveBeenCalled();
    expect(toast()).toContain(MESSAGE);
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
