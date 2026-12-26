import { Location } from '@angular/common';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from '../app';
import { appConfig } from '../app.config';
import { routes } from '../app.routes';

@Component({ selector: 'app-seen-page', template: 'Màn đang xem' })
class SeenPage {}

@Component({ selector: 'app-late-page', template: 'Màn tải sau' })
class LatePage {}

const CHROME = 'Failed to fetch dynamically imported module: http://localhost/chunk-A.js';

describe('không tải được mã của màn', () => {
  let load: () => Promise<Type<unknown>>;

  function app() {
    TestBed.configureTestingModule({ imports: [App], providers: [...appConfig.providers, provideHttpClientTesting(), provideLocationMocks()] });
    const router = TestBed.inject(Router);
    router.resetConfig([{ path: 'dang-xem', component: SeenPage }, { path: 'dang-nhap', component: SeenPage }, { path: 'doi-mat-khau', component: SeenPage }, { path: 'tai-sau', loadComponent: () => load() }, ...routes]);
    const f = TestBed.createComponent(App);
    const el = f.nativeElement as HTMLElement;
    const go = async (url: string) => {
      const error = await router.navigateByUrl(url).then(
        () => null,
        (e: Error) => e,
      );
      await f.whenStable();
      return error;
    };
    const retry = async () => {
      [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === 'Thử lại')!.click();
      await f.whenStable();
    };
    return { el, go, retry, path: () => TestBed.inject(Location).path() };
  }

  const broken = (message: string) => () => Promise.reject(new TypeError(message));

  beforeEach(() => {
    load = broken(CHROME);
  });

  it.each([CHROME, 'error loading dynamically imported module: http://localhost/chunk-A.js', 'Importing a module script failed.'])('đang ở một màn thì ở lại và báo (%s)', async (message) => {
    load = broken(message);
    const { el, go, path } = app();
    await go('/dang-xem');
    await go('/tai-sau');
    expect(path()).toBe('/dang-xem');
    expect(el.textContent).toContain('Màn đang xem');
    expect(el.querySelector('.cb-toast')?.textContent).toContain('Chưa mở được trang này. Bạn kiểm tra mạng rồi bấm lại, hoặc tải lại trang nhé.');
  });

  it('mở trang lần đầu thì hiện trang mất mạng, Thử lại vào đúng địa chỉ', async () => {
    const { el, go, retry, path } = app();
    await go('/tai-sau?ngay=2026-12-31');
    expect(el.textContent).toContain('Mất kết nối mạng');
    // Vẫn chưa có mạng
    await go('/tai-sau?ngay=2026-12-31');
    expect(el.textContent).toContain('Mất kết nối mạng');
    expect(el.querySelector('.cb-toast')?.textContent).toContain('Chưa mở được trang này.');
    load = () => Promise.resolve(LatePage);
    await retry();
    expect(el.textContent).toContain('Màn tải sau');
    expect(path()).toBe('/tai-sau?ngay=2026-12-31');
  });

  it('vừa đăng nhập xong thì hiện trang mất mạng, không bắt đăng nhập lại', async () => {
    const { el, go, retry } = app();
    await go('/dang-nhap?tiep=%2Ftai-sau');
    expect(await go('/tai-sau')).toBeNull();
    expect(el.textContent).toContain('Mất kết nối mạng');
    load = () => Promise.resolve(LatePage);
    await retry();
    expect(el.textContent).toContain('Màn tải sau');
  });

  it('vừa đổi mật khẩu xong thì hiện trang mất mạng, không để lại form cũ', async () => {
    const { el, go, retry } = app();
    await go('/doi-mat-khau');
    expect(await go('/tai-sau')).toBeNull();
    expect(el.textContent).toContain('Mất kết nối mạng');
    load = () => Promise.resolve(LatePage);
    await retry();
    expect(el.textContent).toContain('Màn tải sau');
  });

  it('lỗi khác thì không nhận là mất mạng', async () => {
    load = () => Promise.reject(new Error('hỏng'));
    const { el, go } = app();
    await go('/dang-xem');
    expect((await go('/tai-sau'))?.message).toBe('hỏng');
    expect(el.querySelector('.cb-toast')).toBeNull();
    expect(el.textContent).toContain('Màn đang xem');
  });
});
