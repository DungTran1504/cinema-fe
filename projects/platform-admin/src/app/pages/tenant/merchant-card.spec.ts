import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { SessionStore } from '@cinema/staff';
import { ToastService } from '@cinema/ui';
import { MerchantCardComponent } from './merchant-card';

const SECRET = 'kH3_vQ9-zTq7LmXw2RbYc8NfJ5sGdP1uE6aKo0tViZr';
const NEXT = 'pW8-nB4_xKe1TyUo7QzMh2CgS6vRjL9dF3aIi5wEtXs';
const MASK = '••••••••••••••••';
const ONCE = 'Khóa chỉ hiện một lần, ngay sau khi tạo lại.';
const FAILED = 'Chưa tạo lại được, khóa cũ vẫn dùng. Nếu rạp báo không thanh toán được thì bấm Đồng bộ lại.';
const LOST = 'Chưa rõ đã tạo lại chưa. Bạn bấm Đồng bộ lại để ba nơi dùng cùng một khóa.';
const SYNC_FAILED = 'Chưa đồng bộ lại được vì dịch vụ đặt vé hoặc cổng thanh toán chưa nhận. Bạn bấm Đồng bộ lại sau ít phút nhé.';
const SYNC_LOST = 'Mất kết nối mạng, chưa rõ đã đồng bộ lại chưa. Bạn bấm Đồng bộ lại lần nữa nhé.';
const TITLE = 'Khóa bí mật của Rạp Mây Xanh';

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const url = (id = 't1') => `/api/v1/core/platform/tenants/${id}/merchant`;
const ok = (secret: string | null = SECRET) => (r: TestRequest) => r.flush({ merchantCode: 'MMAYXANH1', secret });
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = `HTTP_${status}`, message = 'Câu của server') => (r: TestRequest) => r.flush({ code, message, details: {} }, { status, statusText: 'x' });
const syncFailed = refuse(502, 'SYNC_FAILED');
const setClipboard = (value: unknown) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value });

@Component({
  imports: [MerchantCardComponent],
  template: `
    @if (open()) {
      <app-merchant-card [tenantId]="id()" [name]="name()" code="MMAYXANH1" [webhooks]="webhooks()" [offline]="offline()" (changed)="changed = changed + 1" />
    }
  `,
})
class Host {
  readonly open = signal(true);
  readonly id = signal('t1');
  readonly name = signal('Rạp Mây Xanh');
  readonly webhooks = signal<{ sent: number; total: number } | null>({ sent: 996, total: 1000 });
  readonly offline = signal(false);
  changed = 0;
}

async function setup() {
  const user = signal<{ id: string } | null>({ id: 'p1' });
  TestBed.configureTestingModule({
    providers: [provideRouter([{ path: '**', component: Host }]), provideHttpClient(), provideHttpClientTesting(), { provide: SessionStore, useValue: { user } }],
  });
  const fixture = TestBed.createComponent(Host);
  const host = fixture.componentInstance;
  const root = fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const ctrl = TestBed.inject(HttpTestingController);
  const toasts = TestBed.inject(ToastService);
  const router = TestBed.inject(Router);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const wait = async (ms: number) => {
    for (let i = 0; i < 3; i++) {
      await vi.advanceTimersByTimeAsync(i ? 0 : ms);
      fixture.detectChanges();
    }
  };
  const settle = () => wait(0);
  await settle();

  /** Nút theo chữ hoặc aria-label; hộp đang mở thì chỉ tìm trong hộp. */
  const button = (label: string) => [...($('.cb-dialog') ?? root).querySelectorAll('button')].find((b) => text(b) === label || b.getAttribute('aria-label') === label);
  const press = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled]).toEqual([label, false]);
    b!.focus();
    b!.click();
    await settle();
  };
  const put = (id = 't1') => {
    const all = ctrl.match(() => true);
    expect(all.map((r) => `${r.request.method} ${r.request.url}`)).toEqual([`PUT ${url(id)}`]);
    return all[0];
  };
  const none = () => expect(ctrl.match(() => true).map((r) => r.request.url)).toEqual([]);
  const answer = async (act: (r: TestRequest) => void, r = put()) => {
    act(r);
    await settle();
  };
  const ask = async () => {
    await press('Tạo lại khóa');
    await press('Tạo lại khóa');
  };
  /** Hỏi, đồng ý rồi trả lời. */
  const regenerate = async (act: (r: TestRequest) => void) => {
    await ask();
    await answer(act);
  };
  const key = () => text($('[data-key]'));
  const strip = () => text($('.ad-banner[role="alert"] span'));
  const dialog = () => text($('.cb-dialog__title'));
  const said = () => toasts.toasts().map((t) => [t.title, t.message, t.action].filter(Boolean).join(' | '));
  const act = async () => {
    toasts.act(toasts.toasts()[0].id);
    await settle();
  };
  const leave = async () => {
    host.open.set(false);
    await settle();
  };
  /** Khóa còn nằm đâu đó trong trang, địa chỉ, storage hay thông báo không. */
  const leaked = () =>
    [document.documentElement.outerHTML, ...[...document.querySelectorAll('input')].map((i) => i.value), location.href, router.url, JSON.stringify([history.state, { ...localStorage }, { ...sessionStorage }, toasts.toasts()])].some(
      (s) => s.includes(SECRET) || s.includes(NEXT),
    );
  return { fixture, host, root, ctrl, toasts, router, user, $, wait, settle, button, press, put, none, answer, ask, regenerate, key, strip, dialog, said, act, leave, leaked };
}

type Card = Awaited<ReturnType<typeof setup>>;

describe('MerchantCardComponent', () => {
  const writeText = vi.fn<(s: string) => Promise<void>>();
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    writeText.mockReset().mockResolvedValue();
    setClipboard({ writeText });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    setClipboard(undefined);
    vi.useRealTimers();
  });

  describe('lúc mở trang', () => {
    it('có mã merchant, ô khóa toàn dấu chấm, không có con mắt hay nút sao chép khóa', async () => {
      const { root, key, button, $, strip } = await setup();
      expect(text($('h2'))).toBe('Merchant thanh toán thử nghiệm');
      expect(text(root)).toContain('MMAYXANH1');
      expect([key(), text(root).includes(ONCE)]).toEqual([MASK, true]);
      expect([button('Hiện khóa bí mật'), button('Sao chép khóa bí mật'), !!button('Sao chép mã merchant'), strip()]).toEqual([undefined, undefined, true, '']);
    });

    it('nhãn webhook theo tỉ lệ, rê chuột thấy là của 24 giờ qua', async () => {
      const { $, host, settle } = await setup();
      const badge = () => $('.cb-badge');
      expect([text(badge()), badge()!.className, badge()!.closest('[title]')?.getAttribute('title')]).toEqual(['Webhook 99,6% thành công', 'cb-badge cb-badge--success', '24 giờ qua']);
      host.webhooks.set({ sent: 95, total: 100 });
      await settle();
      expect(badge()!.className).toContain('cb-badge--warning');
      for (const w of [null, { sent: 0, total: 0 }]) {
        host.webhooks.set(w);
        await settle();
        expect(badge()).toBeNull();
      }
    });
  });

  describe('tạo lại khóa', () => {
    it('hỏi trước; Hủy hoặc Esc thì không gửi gì', async () => {
      const { press, dialog, $, none, settle } = await setup();
      await press('Tạo lại khóa');
      expect([dialog(), text($('.cb-dialog__desc'))]).toEqual(['Tạo lại khóa bí mật?', 'Khóa cũ ngừng hoạt động ngay. Giao dịch đang chờ vẫn được xử lý bằng khóa mới.']);
      // Enter lỡ tay không được đổi khóa
      expect(text(document.activeElement)).toBe('Hủy');
      await press('Hủy');
      expect(dialog()).toBe('');
      await press('Tạo lại khóa');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await settle();
      expect(dialog()).toBe('');
      none();
    });

    it('bấm hai lần chỉ gửi một lần, đang gửi thì hộp không đóng được', async () => {
      const { press, button, settle, put, dialog, none } = await setup();
      await press('Tạo lại khóa');
      const yes = button('Tạo lại khóa')!;
      yes.click();
      yes.click();
      await settle();
      expect(put().request.body).toEqual({ regenerateSecret: true });
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await settle();
      expect([dialog(), yes.disabled, button('Hủy')!.disabled]).toEqual(['Tạo lại khóa bí mật?', true, true]);
      none();
    });

    it('xong: hiện khóa, đứng sẵn ở nút sao chép, báo trang tải lại', async () => {
      const { regenerate, key, dialog, button, host, root, said, strip } = await setup();
      await regenerate(ok());
      expect([key(), dialog(), strip(), host.changed]).toEqual([SECRET, '', '', 1]);
      expect(document.activeElement).toBe(button('Sao chép khóa bí mật'));
      expect(button('Hiện khóa bí mật')!.getAttribute('aria-pressed')).toBe('true');
      expect([text(root).includes(ONCE), text(root).includes('Khóa mới chỉ xem được tới khi bạn rời trang này, và tự che sau 30 giây.')]).toEqual([false, true]);
      expect(said()).toEqual(['Đã tạo lại khóa bí mật']);
    });

    it('tự che sau 30 giây, con mắt mở lại được thêm 30 giây', async () => {
      const { regenerate, key, wait, leaked, press, button } = await setup();
      await regenerate(ok());
      await wait(29_900);
      expect(key()).toBe(SECRET);
      await wait(100);
      expect([key(), leaked(), button('Hiện khóa bí mật')!.getAttribute('aria-pressed')]).toEqual([MASK, false, 'false']);
      await press('Hiện khóa bí mật');
      await wait(29_900);
      expect(key()).toBe(SECRET);
      await wait(100);
      expect(key()).toBe(MASK);
    });

    it('bấm con mắt để che ngay; mở lại thì tính đủ 30 giây từ lúc mở', async () => {
      const { regenerate, key, wait, press } = await setup();
      await regenerate(ok());
      await wait(20_000);
      await press('Hiện khóa bí mật');
      expect(key()).toBe(MASK);
      await press('Hiện khóa bí mật');
      await wait(15_000);
      expect(key()).toBe(SECRET);
    });

    it('tạo lại lần nữa thì hiện khóa mới nhất, khóa trước mất hẳn', async () => {
      const { regenerate, key, root, wait } = await setup();
      await regenerate(ok());
      await wait(25_000);
      await regenerate(ok(NEXT));
      await wait(10_000);
      expect([key(), root.outerHTML.includes(SECRET)]).toEqual([NEXT, false]);
    });

    it('số liệu tự làm mới: khóa đang hiện, hộp đang mở và focus ở nguyên', async () => {
      const { regenerate, key, press, host, settle, dialog, button } = await setup();
      await regenerate(ok());
      host.webhooks.set({ sent: 5, total: 10 });
      await settle();
      expect([key(), document.activeElement]).toEqual([SECRET, button('Sao chép khóa bí mật')]);
      await press('Tạo lại khóa');
      host.webhooks.set(null);
      await settle();
      expect([dialog(), text(document.activeElement)]).toEqual(['Tạo lại khóa bí mật?', 'Hủy']);
    });
  });

  describe('sao chép', () => {
    it('chép đúng khóa, kể cả lúc đang che, mà không làm hiện ra', async () => {
      const { regenerate, press, wait, key, said, toasts } = await setup();
      await regenerate(ok());
      await wait(30_000);
      toasts.clear();
      await press('Sao chép khóa bí mật');
      expect([writeText.mock.calls, key(), said()]).toEqual([[[SECRET]], MASK, ['Đã sao chép khóa bí mật']]);
    });

    it('mã merchant', async () => {
      const { press, said } = await setup();
      await press('Sao chép mã merchant');
      expect([writeText.mock.calls, said()]).toEqual([[['MMAYXANH1']], ['Đã sao chép mã merchant']]);
    });

    it.each([
      ['bị chặn', { writeText: () => Promise.reject(new DOMException('x', 'NotAllowedError')) }],
      ['không có', undefined],
    ])('clipboard %s: hiện ra và bôi chọn sẵn để tự chép', async (_, clipboard) => {
      setClipboard(clipboard);
      const { regenerate, press, wait, key, said, toasts } = await setup();
      await press('Sao chép mã merchant');
      expect(getSelection()!.toString()).toBe('MMAYXANH1');
      await regenerate(ok());
      await wait(30_000);
      toasts.clear();
      await press('Sao chép khóa bí mật');
      expect([key(), getSelection()!.toString(), said()]).toEqual([SECRET, SECRET, ['Trình duyệt không cho sao chép. Khóa bí mật đã được bôi chọn, bạn tự chép nhé.']]);
      await wait(30_000);
      expect(key()).toBe(MASK);
    });
  });

  describe('khóa không nằm lại', () => {
    /** Khóa còn trong bộ nhớ của thẻ không: có thì con mắt mở lại được. */
    const kept = (t: Card) => !!t.button('Hiện khóa bí mật');

    it('đổi sang rạp khác thì mất, quay lại cũng không còn', async () => {
      const t = await setup();
      await t.regenerate(ok());
      t.host.id.set('t2');
      await t.settle();
      expect([t.key(), kept(t), t.leaked()]).toEqual([MASK, false, false]);
      t.host.id.set('t1');
      await t.settle();
      expect([t.key(), kept(t)]).toEqual([MASK, false]);
    });

    it.each([
      ['đăng xuất', null],
      ['người khác đăng nhập', { id: 'p2' }],
    ])('%s thì mất ngay, chưa cần rời trang', async (_, next) => {
      const t = await setup();
      await t.regenerate(ok());
      t.user.set(next);
      await t.settle();
      expect([t.key(), kept(t), t.leaked()]).toEqual([MASK, false, false]);
    });

    it('rời trang thì mất hẳn; không ghi ra thông báo, storage, địa chỉ, console', async () => {
      const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => undefined));
      const t = await setup();
      await t.regenerate(ok());
      await t.press('Sao chép khóa bí mật');
      expect(t.leaked()).toBe(true);
      const card = t.fixture.debugElement.query(By.directive(MerchantCardComponent)).componentInstance as unknown as { state: () => object };
      expect(JSON.stringify(card.state())).toContain(SECRET);
      await t.leave();
      // Thông báo có thể còn giữ thẻ sau khi rời trang.
      expect(card.state()).toEqual({});
      expect([t.leaked(), t.said().filter((s) => s.includes('|'))]).toEqual([false, []]);
      t.host.open.set(true);
      await t.settle();
      expect([t.key(), kept(t)]).toEqual([MASK, false]);
      expect(JSON.stringify(logs.map((l) => l.mock.calls))).not.toContain(SECRET);
      logs.forEach((l) => l.mockRestore());
    });
  });

  describe('chưa tạo lại được', () => {
    it('một dịch vụ không nhận: khóa cũ vẫn dùng, có nút Đồng bộ lại; đồng bộ xong thì hết dải báo', async () => {
      const { regenerate, strip, dialog, press, put, answer, said, host, button } = await setup();
      await regenerate(syncFailed);
      expect([strip(), dialog(), said()]).toEqual([FAILED, '', []]);
      await press('Đồng bộ lại');
      const r = put();
      expect(r.request.body).toEqual({ regenerateSecret: false });
      await answer(ok(null), r);
      expect([strip(), said(), host.changed]).toEqual(['', ['Đã đồng bộ lại, ba nơi đang dùng cùng một khóa'], 1]);
      expect(document.activeElement).toBe(button('Tạo lại khóa'));
    });

    it('khóa cũ vẫn dùng thì khóa đang xem còn nguyên; chưa rõ thì bỏ, vì có thể đã hết dùng', async () => {
      const { regenerate, key, button } = await setup();
      await regenerate(ok());
      await regenerate(syncFailed);
      expect(key()).toBe(SECRET);
      await regenerate(lose);
      expect([key(), button('Hiện khóa bí mật')]).toEqual([MASK, undefined]);
    });

    it.each([
      ['mất mạng', lose],
      ['server hỏng giữa chừng', refuse(500)],
      ['cổng vào hết giờ', refuse(504)],
      ['cổng vào báo 502 mà không phải SYNC_FAILED', refuse(502)],
      ['thân trả lời hỏng', (r: TestRequest) => r.error(new ProgressEvent('error'), { status: 200, statusText: 'OK' })],
    ])('mất phản hồi (%s): nói chưa rõ, cùng nút Đồng bộ lại', async (_, act) => {
      const { regenerate, strip, press, answer, dialog } = await setup();
      await regenerate(act);
      expect([strip(), dialog()]).toEqual([LOST, '']);
      await press('Đồng bộ lại');
      await answer(ok(null));
      expect(strip()).toBe('');
    });

    it('server treo quá 20 giây cũng là mất phản hồi', async () => {
      const { ask, wait, strip } = await setup();
      await ask();
      await wait(19_900);
      expect(strip()).toBe('');
      await wait(100);
      expect(strip()).toBe(LOST);
    });

    it('đang có dải báo mà tạo lại được thì hết dải, hiện khóa', async () => {
      const { regenerate, strip, key } = await setup();
      await regenerate(lose);
      await regenerate(ok());
      expect([strip(), key()]).toEqual(['', SECRET]);
    });

    it('đồng bộ lại cũng hỏng: dải ở lại, nói đúng lý do, bấm tiếp được', async () => {
      const { regenerate, strip, press, answer, button } = await setup();
      await regenerate(syncFailed);
      for (const [act, want] of [
        [syncFailed, SYNC_FAILED],
        [lose, SYNC_LOST],
        [refuse(403), 'Chưa đồng bộ lại được. Tài khoản này không có quyền làm việc này.'],
      ] as const) {
        await press('Đồng bộ lại');
        await answer(act);
        expect([strip(), document.activeElement]).toEqual([want, button('Đồng bộ lại')]);
      }
      await press('Đồng bộ lại');
      await answer(ok(null));
      expect(strip()).toBe('');
    });

    it('đang đồng bộ: bấm hai lần chỉ gửi một lần, chưa cho tạo lại khóa', async () => {
      const { regenerate, button, settle, put, none } = await setup();
      await regenerate(syncFailed);
      const sync = button('Đồng bộ lại')!;
      sync.click();
      sync.click();
      await settle();
      put();
      expect([sync.disabled, button('Tạo lại khóa')!.disabled]).toEqual([true, true]);
      none();
    });

    it.each([
      [403, 'Tài khoản này không có quyền làm việc này.'],
      [404, 'Không tìm thấy rạp này nữa.'],
      [409, 'Câu của server'],
    ])('bị từ chối (%i): khóa không đổi nên chỉ báo, không có dải', async (status, want) => {
      const { regenerate, strip, dialog, said } = await setup();
      await regenerate(refuse(status));
      expect([strip(), dialog(), said()]).toEqual(['', '', [want]]);
    });

    it('đang chưa rõ mà tạo lại bị từ chối: dải báo cũ còn nguyên, rời trang giữa chừng cũng vậy', async () => {
      const t = await setup();
      await t.regenerate(lose);
      await t.regenerate(refuse(409));
      expect([t.strip(), t.said()]).toEqual([LOST, ['Câu của server']]);
      for (const status of [409, 401]) {
        t.toasts.clear();
        await t.ask();
        const r = t.put();
        await t.leave();
        await t.answer(refuse(status), r);
        expect(t.said()).toEqual([`${TITLE} | ${LOST} | Đồng bộ lại`]);
        t.host.open.set(true);
        await t.settle();
        await t.regenerate(lose);
      }
    });

    it('hết phiên: hộp hỏi còn nguyên để bấm lại, không báo gì thêm', async () => {
      const { regenerate, strip, dialog, said, press, answer, key } = await setup();
      await regenerate(refuse(401));
      expect([strip(), dialog(), said()]).toEqual(['', 'Tạo lại khóa bí mật?', []]);
      await press('Tạo lại khóa');
      await answer(ok());
      expect(key()).toBe(SECRET);
    });
  });

  describe('rời trang giữa chừng', () => {
    const walkOut = async () => {
      const t = await setup();
      await t.ask();
      const r = t.put();
      await t.leave();
      return { t, r };
    };

    it('đã tạo xong: nói khóa mới chưa ai thấy, thông báo giữ tới khi đóng, không có khóa', async () => {
      const { t, r } = await walkOut();
      await t.answer(ok(), r);
      expect(t.toasts.toasts()).toMatchObject([
        { title: TITLE, message: 'Đã tạo lại xong nhưng bạn rời trang trước khi khóa mới hiện ra. Rạp vẫn thanh toán được; cần xem khóa thì bạn tạo lại lần nữa.', action: 'Mở rạp', duration: 0 },
      ]);
      expect(t.leaked()).toBe(false);
      await t.act();
      expect([t.router.url, t.said()]).toEqual(['/rap/t1', []]);
    });

    it.each([
      ['SYNC_FAILED', syncFailed, FAILED],
      ['mất phản hồi', lose, LOST],
    ])('%s: nhắc ở thông báo, bấm Đồng bộ lại ngay tại đó', async (_, act, want) => {
      const { t, r } = await walkOut();
      await t.answer(act, r);
      expect(t.toasts.toasts()).toMatchObject([{ title: TITLE, message: want, action: 'Đồng bộ lại', duration: 0 }]);
      await t.act();
      const again = t.put();
      expect(again.request.body).toEqual({ regenerateSecret: false });
      await t.answer(syncFailed, again);
      expect(t.said()).toEqual([`${TITLE} | ${SYNC_FAILED} | Đồng bộ lại`]);
      await t.act();
      await t.answer(ok(null));
      expect(t.said()).toEqual([`${TITLE} | Đã đồng bộ lại, ba nơi đang dùng cùng một khóa`]);
    });

    it('bị từ chối: nói chưa tạo lại được', async () => {
      const { t, r } = await walkOut();
      await t.answer(refuse(403), r);
      expect(t.said()).toEqual([`${TITLE} | Chưa tạo lại được. Tài khoản này không có quyền làm việc này.`]);
    });

    it.each([
      ['đã đăng xuất', null],
      ['người khác đã đăng nhập', { id: 'p2' }],
    ])('%s: không nói gì, dù kết quả thế nào', async (_, next) => {
      for (const act of [ok(), syncFailed, lose]) {
        const { t, r } = await walkOut();
        t.user.set(next);
        await t.answer(act, r);
        expect([t.said(), t.leaked()]).toEqual([[], false]);
        TestBed.resetTestingModule();
      }
    });

    it('còn dải báo mà rời trang thì lời nhắc đi theo; đã đồng bộ xong thì thôi', async () => {
      const t = await setup();
      await t.regenerate(lose);
      await t.leave();
      expect(t.said()).toEqual([`${TITLE} | ${LOST} | Đồng bộ lại`]);
      t.toasts.clear();
      t.host.open.set(true);
      await t.settle();
      await t.regenerate(syncFailed);
      await t.press('Đồng bộ lại');
      await t.answer(ok(null));
      t.toasts.clear();
      await t.leave();
      expect(t.said()).toEqual([]);
    });

    it('rời trang lúc đang đồng bộ: chỉ một thông báo, theo kết quả', async () => {
      const t = await setup();
      await t.regenerate(lose);
      await t.press('Đồng bộ lại');
      const r = t.put();
      await t.leave();
      expect(t.said()).toEqual([]);
      await t.answer(lose, r);
      expect(t.said()).toEqual([`${TITLE} | ${SYNC_LOST} | Đồng bộ lại`]);
    });

    it('tải lại hoặc đóng trang thì lời nhắc không đi theo được: trình duyệt hỏi lại khi đang gửi hoặc còn dải báo', async () => {
      const asks = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
      const t = await setup();
      expect(asks()).toBe(false);
      await t.ask();
      expect(asks()).toBe(true);
      await t.answer(lose);
      expect(asks()).toBe(true);
      await t.press('Đồng bộ lại');
      await t.answer(ok(null));
      await t.regenerate(ok());
      expect(asks()).toBe(false);
    });

    it('sang rạp khác khi đang gửi: khóa không hiện ở rạp mới, rạp mới dùng được ngay', async () => {
      const t = await setup();
      await t.ask();
      const r = t.put();
      t.host.id.set('t2');
      t.host.name.set('Rạp Hải Đăng');
      await t.settle();
      expect([t.dialog(), t.button('Tạo lại khóa')!.disabled]).toEqual(['', false]);
      await t.answer(ok(), r);
      expect([t.key(), t.leaked(), t.host.changed, t.toasts.toasts()[0].title]).toEqual([MASK, false, 0, TITLE]);
      await t.ask();
      await t.answer(ok(NEXT), t.put('t2'));
      expect(t.key()).toBe(NEXT);
    });
  });

  it('mất mạng: khóa hai nút ghi, vẫn xem và chép được khóa đang có', async () => {
    const { regenerate, host, settle, button, press, key } = await setup();
    await regenerate(ok());
    await regenerate(syncFailed);
    host.offline.set(true);
    await settle();
    expect(['Tạo lại khóa', 'Đồng bộ lại'].map((l) => button(l)!.disabled)).toEqual([true, true]);
    await press('Hiện khóa bí mật');
    expect(key()).toBe(MASK);
    await press('Sao chép khóa bí mật');
    expect(writeText.mock.calls).toEqual([[SECRET]]);
  });

  it('mất mạng lúc hộp đang mở: chưa cho đồng ý, có mạng lại thì bấm tiếp được', async () => {
    const { press, host, settle, button, put } = await setup();
    await press('Tạo lại khóa');
    host.offline.set(true);
    await settle();
    expect(['Hủy', 'Tạo lại khóa'].map((l) => button(l)!.disabled)).toEqual([false, true]);
    host.offline.set(false);
    await settle();
    await press('Tạo lại khóa');
    put();
  });
});
