import { Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AccountMenuComponent } from './account-menu';

@Component({ template: '' })
class Blank {}

@Component({
  imports: [AccountMenuComponent],
  template: `
    <a href="#" id="truoc">Trước</a>
    <main>Nội dung</main>
    <app-account-menu name="Lâm Hà" role="Chủ rạp" [loggingOut]="loggingOut()" (logout)="logouts = logouts + 1" />
  `,
})
class Host {
  readonly loggingOut = signal(false);
  readonly menu = viewChild.required(AccountMenuComponent);
  logouts = 0;
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

async function setup() {
  TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', component: Blank }])] });
  const router = TestBed.inject(Router);
  await router.navigateByUrl('/lich-chieu?ngay=2026-12-25');
  const f = TestBed.createComponent(Host);
  const root = f.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const draw = async () => {
    await new Promise((r) => setTimeout(r));
    await f.whenStable();
  };
  await draw();
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const trigger = () => $<HTMLButtonElement>('button[aria-expanded]');
  const items = () => [...root.querySelectorAll<HTMLElement>('#tai-khoan a, #tai-khoan button')];
  const open = async () => {
    trigger().focus();
    trigger().click();
    await draw();
    expect([trigger().getAttribute('aria-expanded'), items().map(text)]).toEqual(['true', ['Đổi mật khẩu', 'Đăng xuất']]);
  };
  const closed = () => expect([trigger().getAttribute('aria-expanded'), items()]).toEqual(['false', []]);
  return { f, host: f.componentInstance, router, draw, $, trigger, items, open, closed };
}

describe('AccountMenuComponent', () => {
  afterEach(() => document.body.replaceChildren());

  it('chữ viết tắt, tên, vai trò; nút trỏ tới menu, bấm lần nữa thì đóng', async () => {
    const { trigger, items, open, closed, draw, $ } = await setup();
    expect(text(trigger())).toBe('LHLâm HàChủ rạp');
    closed();
    await open();
    expect($(`#${trigger().getAttribute('aria-controls')}`).contains(items()[1])).toBe(true);
    trigger().click();
    await draw();
    closed();
  });

  it('Esc đóng và trả focus', async () => {
    const { trigger, items, open, closed, draw } = await setup();
    await open();
    items()[1].focus();
    items()[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await draw();
    closed();
    expect(document.activeElement).toBe(trigger());
  });

  it('bấm ngoài thì đóng và trả focus; bấm trong menu, hoặc lúc menu đang đóng thì không đụng focus', async () => {
    const { trigger, open, closed, draw, $ } = await setup();
    await open();
    $('#tai-khoan').click();
    await draw();
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    // trình duyệt bỏ focus trước khi phát click
    trigger().blur();
    $('main').click();
    await draw();
    closed();
    expect(document.activeElement).toBe(trigger());
    trigger().blur();
    $('main').click();
    expect(document.activeElement).toBe(document.body);
  });

  it('focus sang chỗ khác thì đóng, để focus ở đó', async () => {
    const { items, open, closed, draw, $ } = await setup();
    await open();
    items()[1].focus();
    await draw();
    expect(items()).toHaveLength(2);
    $('#truoc').focus();
    await draw();
    closed();
    expect(document.activeElement).toBe($('#truoc'));
  });

  it('chuyển trang thì đóng', async () => {
    const { router, open, closed, draw } = await setup();
    await open();
    await router.navigateByUrl('/phim');
    await draw();
    closed();
  });

  it('Đổi mật khẩu nhớ trang đang mở', async () => {
    const { items, open } = await setup();
    await open();
    expect(items()[0].getAttribute('href')).toBe('/doi-mat-khau?tiep=%2Flich-chieu%3Fngay%3D2026-12-25');
  });

  it('Đăng xuất: báo cho khung, menu còn mở tới khi khung đóng; đang đăng xuất thì khóa nút', async () => {
    const { host, trigger, items, open, closed, draw } = await setup();
    await open();
    items()[1].click();
    host.loggingOut.set(true);
    await draw();
    expect([host.logouts, items()[1].hasAttribute('disabled')]).toEqual([1, true]);
    host.menu().close();
    expect(document.activeElement).toBe(trigger());
    await draw();
    closed();
  });
});
