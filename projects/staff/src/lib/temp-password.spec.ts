import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { IssuedStaff } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { TempPasswordComponent } from './temp-password';

const SECRET = 'Kx7mPq2RtW';
const DUYEN: IssuedStaff = {
  id: 's6', email: 'duyen.le@example.com', name: 'Lê Duyên', roles: ['TICKET_CHECKER'], cinemaIds: ['c2'], active: true,
  mustChangePassword: true, tempPasswordExpiresAt: '2026-12-13T19:12:00Z', lastSeenAt: null, tempPassword: SECRET,
};

@Component({
  imports: [TempPasswordComponent],
  template: `
    @if (staff(); as s) {
      <app-temp-password [staff]="s" (dismiss)="closed = closed + 1; staff.set(undefined)" />
    }
  `,
})
class Host {
  readonly staff = signal<IssuedStaff | undefined>(DUYEN);
  closed = 0;
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const setClipboard = (value: unknown) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value });

async function setup() {
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const settle = async () => {
    for (let i = 0; i < 2; i++) {
      await new Promise((r) => setTimeout(r));
      await fixture.whenStable();
    }
  };
  await settle();
  const box = () => $<HTMLInputElement>('input')!;
  const button = (label: string) => [...root.querySelectorAll('button')].find((b) => text(b) === label)!;
  const copy = async () => {
    button('Sao chép').click();
    await settle();
  };
  /** Mật khẩu còn nằm đâu đó trong trang không (chữ, thuộc tính, giá trị ô). */
  const leaked = () => document.documentElement.outerHTML.includes(SECRET) || [...document.querySelectorAll('input')].some((i) => i.value.includes(SECRET));
  return { fixture, host, root, $, settle, box, button, copy, leaked };
}

describe('TempPasswordComponent', () => {
  const writeText = vi.fn<(s: string) => Promise<void>>();
  beforeEach(() => {
    writeText.mockReset().mockResolvedValue();
    setClipboard({ writeText });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    setClipboard(undefined);
  });

  it('mật khẩu trong ô chữ mono chỉ đọc, có email để gửi, dặn chỉ hiện một lần', async () => {
    const { $, box, button } = await setup();
    expect(text($('.cb-dialog__title'))).toBe('Mật khẩu tạm của Lê Duyên');
    expect(text($('.cb-dialog__desc'))).toBe('Gửi cho nhân viên cùng email đăng nhập duyen.le@example.com. Mật khẩu có hiệu lực 48 giờ.');
    expect([box().value, box().readOnly, box().getAttribute('aria-label'), box().autocomplete]).toEqual([SECRET, true, 'Mật khẩu tạm', 'off']);
    expect(box().classList).toContain('cb-field__input--mono');
    expect(text($('.cb-dialog__body'))).toContain('Mật khẩu này chỉ hiện một lần. Đóng rồi mà quên thì cấp lại mật khẩu khác.');
    expect(document.activeElement).toBe(button('Sao chép'));
  });

  it('mật khẩu của chủ rạp thì dặn gửi cho chủ rạp', async () => {
    const f = TestBed.createComponent(TempPasswordComponent);
    f.componentRef.setInput('staff', DUYEN);
    f.componentRef.setInput('to', 'chủ rạp');
    await f.whenStable();
    expect(text((f.nativeElement as HTMLElement).querySelector('.cb-dialog__desc'))).toBe('Gửi cho chủ rạp cùng email đăng nhập duyen.le@example.com. Mật khẩu có hiệu lực 48 giờ.');
  });

  it('Sao chép: đúng mật khẩu, báo đã chép', async () => {
    const { copy, $ } = await setup();
    expect(text($('[role="status"]'))).toBe('');
    await copy();
    expect(writeText.mock.calls).toEqual([[SECRET]]);
    expect(text($('[role="status"]'))).toBe('Đã sao chép');
  });

  it.each([
    ['bị chặn', { writeText: () => Promise.reject(new DOMException('x', 'NotAllowedError')) }],
    ['không có', undefined],
  ])('clipboard %s: bôi chọn sẵn để tự chép', async (_, clipboard) => {
    setClipboard(clipboard);
    const { copy, box, $ } = await setup();
    await copy();
    expect(document.activeElement).toBe(box());
    expect([box().selectionStart, box().selectionEnd]).toEqual([0, SECRET.length]);
    expect(text($('[role="status"]'))).toBe('Trình duyệt không cho sao chép. Mật khẩu đã được bôi chọn, bạn tự chép nhé.');
  });

  it('bấm nền không đóng; Esc đóng, đóng xong trang không còn mật khẩu', async () => {
    const { $, settle, host, leaked } = await setup();
    $('.cb-scrim')!.click();
    await settle();
    expect([host.closed, leaked()]).toEqual([0, true]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect([host.closed, leaked(), $('.cb-dialog')]).toEqual([1, false, null]);
  });

  it('nút Đóng cũng đóng', async () => {
    const { button, settle, host, leaked } = await setup();
    button('Đóng').click();
    await settle();
    expect([host.closed, leaked()]).toEqual([1, false]);
  });

  it('không ghi mật khẩu ra thông báo, bộ nhớ trình duyệt, console, địa chỉ', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
    localStorage.clear();
    sessionStorage.clear();
    const { copy, button, settle } = await setup();
    await copy();
    button('Đóng').click();
    await settle();
    const said = JSON.stringify([TestBed.inject(ToastService).toasts(), logs.map((l) => l.mock.calls), { ...localStorage }, { ...sessionStorage }, location.href, history.state]);
    expect(said).not.toContain(SECRET);
    logs.forEach((l) => l.mockRestore());
  });
});
