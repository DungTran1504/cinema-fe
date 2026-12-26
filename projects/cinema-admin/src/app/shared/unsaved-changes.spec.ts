import { BrowserPlatformLocation, PlatformLocation } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from '../app';
import { appConfig } from '../app.config';
import { AUTH, REFUSED, settle, tokens } from '../core/session.fixture';
import { SessionStore } from '../core/session.store';
import { AdminShell } from '../shell/admin-shell';
import { UnsavedChanges, unsavedGuard } from './unsaved-changes';

@Component({ template: '<h1>Tổng quan</h1>' })
class HomePage {}

@Component({ template: '<h1>Lịch chiếu</h1>' })
class ListPage {}

@Component({ template: '<h1>Đăng nhập</h1>' })
class SignInPage {}

const where = signal<string | undefined>(undefined);

@Component({ template: '<h1>Form</h1><input aria-label="Tên" (input)="dirty.set(true)" />' })
class FormPage {
  protected readonly dirty = signal(false);
  constructor() {
    inject(UnsavedChanges).track(this.dirty, inject(DestroyRef), where);
  }
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const see = (check: () => void) => vi.waitFor(check, { timeout: 3000, interval: 5 });
/** Đủ lâu để một lần điều hướng thừa (nếu có) kịp chạy. */
const quiet = () => new Promise((r) => setTimeout(r, 50));

/** App thật trên lịch sử trình duyệt thật của jsdom, để cấu hình router trong app.config được kiểm luôn. */
async function setup() {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [...appConfig.providers, provideHttpClientTesting(), { provide: PlatformLocation, useExisting: BrowserPlatformLocation }],
  });
  const router = TestBed.inject(Router);
  router.resetConfig([
    { path: 'dang-nhap', component: SignInPage },
    {
      path: '',
      component: AdminShell,
      children: [
        { path: 'tong-quan', component: HomePage },
        { path: 'lich-chieu', component: ListPage },
        { path: 'form', component: FormPage, canDeactivate: [unsavedGuard] },
        { path: 'form/:id', component: FormPage, canDeactivate: [unsavedGuard] },
      ],
    },
  ]);
  router.setUpLocationChangeListener();
  const ctrl = TestBed.inject(HttpTestingController);
  const session = TestBed.inject(SessionStore);
  const login = session.login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles: ['TENANT_OWNER'] }));
  await login;

  const f = TestBed.createComponent(App);
  const el = f.nativeElement as HTMLElement;
  document.body.appendChild(el);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => el.querySelector<T>(sel);
  const dialogs = () => [...el.querySelectorAll('.cb-dialog')];
  const titles = () => dialogs().map((d) => text(d.querySelector('h2')));
  const press = (label: string) => [...el.querySelectorAll<HTMLButtonElement>('.cb-dialog__actions button')].find((b) => text(b) === label)!.click();
  const asked = () => see(() => expect(titles()).toEqual(['Bạn có thay đổi chưa lưu']));
  /** Trang đang hiện và địa chỉ đều đúng. */
  const at = (heading: string, path: string) => see(() => expect([text($('h1')), location.pathname, dialogs().length]).toEqual([heading, path, 0]));
  const go = async (path: string) => {
    await router.navigateByUrl(path);
    await f.whenStable();
  };
  const input = () => $<HTMLInputElement>('input')!;
  const type = () => {
    input().focus();
    input().value = 'Phim mới';
    input().dispatchEvent(new Event('input'));
  };
  const link = (label: string) => [...el.querySelectorAll<HTMLAnchorElement>('nav a')].find((a) => text(a) === label)!;
  const reload = () => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  };
  await go('/tong-quan');
  await go('/lich-chieu');
  await go('/form');
  return { ctrl, session, router, $, titles, press, asked, at, go, input, type, link, reload, unsaved: TestBed.inject(UnsavedChanges) };
}

describe('hỏi trước khi rời trang chưa lưu', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    where.set(undefined);
  });
  afterEach(() => document.body.replaceChildren());

  it('không có gì thì đi ngay', async () => {
    const { at, link, reload, unsaved } = await setup();
    expect(await unsaved.confirm()).toBe(true);
    expect(reload()).toBe(false);
    link('Tổng quan').click();
    await at('Tổng quan', '/tong-quan');
  });

  it('đang có thay đổi thì hỏi trước khi rời', async () => {
    const { $, at, asked, press, type, input, link } = await setup();
    type();
    const field = input();
    link('Tổng quan').focus();
    link('Tổng quan').click();
    await asked();
    expect([text($('.cb-dialog__desc')), text(document.activeElement)]).toEqual(['Rời trang này thì mất các thay đổi vừa làm.', 'Ở lại']);
    press('Ở lại');
    await at('Form', '/form');
    await quiet();
    await at('Form', '/form');
    expect([input() === field, input().value, document.activeElement === link('Tổng quan')]).toEqual([true, 'Phim mới', true]);
    link('Tổng quan').click();
    await asked();
    press('Rời trang');
    await at('Tổng quan', '/tong-quan');
  });

  it('trang nói thêm được chỗ nào chưa lưu', async () => {
    const { $, asked, type, link } = await setup();
    where.set('Bảng giá Mây Xanh Quận 1 chưa lưu.');
    type();
    link('Tổng quan').click();
    await asked();
    expect(text($('.cb-dialog__desc'))).toBe('Bảng giá Mây Xanh Quận 1 chưa lưu. Rời trang này thì mất các thay đổi vừa làm.');
  });

  it.each([
    ['Esc', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))],
    ['bấm nền', () => document.querySelector<HTMLElement>('.cb-scrim')!.click()],
    ['nút Đóng', () => document.querySelector<HTMLElement>('.cb-dialog__close')!.click()],
  ])('%s là Ở lại', async (_, close) => {
    const { at, asked, type, link, input } = await setup();
    type();
    link('Tổng quan').click();
    await asked();
    close();
    await at('Form', '/form');
    expect(input().value).toBe('Phim mới');
  });

  it('bấm Back rồi Ở lại: bấm Back lần nữa vẫn về đúng trang trước', async () => {
    const { at, asked, press, type, input } = await setup();
    type();
    history.back();
    await asked();
    press('Ở lại');
    await at('Form', '/form');
    await quiet();
    expect([input().value, document.activeElement === input()]).toEqual(['Phim mới', true]);
    history.back();
    await asked();
    press('Rời trang');
    await at('Lịch chiếu', '/lich-chieu');
    history.back();
    await at('Tổng quan', '/tong-quan');
  });

  it('bấm Back hai lần khi đang hỏi: một hộp, Ở lại thì về đúng form', async () => {
    const { at, asked, press, type, input } = await setup();
    type();
    history.back();
    await asked();
    history.back();
    await see(() => expect(location.pathname).toBe('/tong-quan'));
    await quiet();
    await asked();
    press('Ở lại');
    await at('Form', '/form');
    expect(input().value).toBe('Phim mới');
    history.back();
    await asked();
    history.back();
    await see(() => expect(location.pathname).toBe('/tong-quan'));
    await quiet();
    press('Rời trang');
    await at('Tổng quan', '/tong-quan');
  });

  it('bấm Back rồi bấm Forward khi đang hỏi: hộp tự đóng, vẫn ở form', async () => {
    const { at, asked, type, input, unsaved } = await setup();
    type();
    history.back();
    await asked();
    history.forward();
    await at('Form', '/form');
    expect([input().value, unsaved.asking()]).toEqual(['Phim mới', false]);
  });

  it('đổi tham số của chính trang đó cũng hỏi, đổi query thì không', async () => {
    const { at, asked, press, go, type, router } = await setup();
    await go('/form/1');
    type();
    await go('/form/1?muc=2');
    await at('Form', '/form/1');
    const nav = router.navigateByUrl('/form/2');
    await asked();
    press('Ở lại');
    expect(await nav).toBe(false);
    await at('Form', '/form/1');
  });

  it('F5 thì trình duyệt hỏi', async () => {
    const { type, reload } = await setup();
    type();
    expect(reload()).toBe(true);
  });

  it('trang đóng rồi thì thôi theo dõi', async () => {
    const { at, asked, press, type, link, reload, unsaved, go } = await setup();
    type();
    link('Tổng quan').click();
    await asked();
    press('Rời trang');
    await at('Tổng quan', '/tong-quan');
    expect([reload(), await unsaved.confirm()]).toEqual([false, true]);
    await go('/form');
    link('Lịch chiếu').click();
    await at('Lịch chiếu', '/lich-chieu');
  });

  it('confirm() lúc hộp đang mở: chung một câu trả lời', async () => {
    const { type, unsaved } = await setup();
    type();
    for (const leave of [false, true]) {
      const both = Promise.all([unsaved.confirm(), unsaved.confirm()]);
      expect(unsaved.asking()).toBe(true);
      unsaved.answer(leave);
      expect([await both, unsaved.asking()]).toEqual([[leave, leave], false]);
    }
  });

  describe('hết phiên', () => {
    async function expired(asking: boolean) {
      const s = await setup();
      s.type();
      if (asking) {
        s.link('Tổng quan').click();
        await s.asked();
      }
      TestBed.inject(HttpClient).get('/api/v1/booking/x').subscribe({ error: () => undefined });
      s.ctrl.expectOne('/api/v1/booking/x').flush({}, { status: 401, statusText: 'x' });
      await settle();
      s.ctrl.expectOne(`${AUTH}/refresh`).flush(...REFUSED);
      await see(() => expect(s.titles()).toContain('Phiên đăng nhập đã hết hạn'));
      s.press('Đăng nhập lại');
      await s.at('Đăng nhập', '/dang-nhap');
      return s;
    }

    it('Đăng nhập lại đi được, không bị hỏi chặn', async () => {
      const { unsaved } = await expired(false);
      expect(unsaved.asking()).toBe(false);
    });

    it('hết phiên lúc đang hỏi: đăng nhập lại xong không còn hộp hỏi cũ', async () => {
      const { ctrl, session, go, at, unsaved } = await expired(true);
      expect(unsaved.asking()).toBe(false);
      const login = session.login('a@b.c', 'mat-khau', true);
      ctrl.expectOne(`${AUTH}/login`).flush(tokens(3, { roles: ['TENANT_OWNER'] }));
      await login;
      await go('/tong-quan');
      await at('Tổng quan', '/tong-quan');
    });
  });
});
