import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { PlatformTenant } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { settle as tick } from '@cinema/staff/testing';
import { ToastService } from '@cinema/ui';
import { PlatformData } from '../../core/platform-data';
import { tenant, tenantDetail } from '../../core/platform.fixture';
import { LockDialogComponent, TenantLock } from './lock-dialog';

const HAI_DANG = tenant({ id: 't2', name: 'Rạp Hải Đăng', slug: 'hai-dang' });
const LOCKED = { ...HAI_DANG, status: 'LOCKED' } as const;
const AGAIN = 'Bạn bấm lại nhé.';

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const url = (id = 't2') => `/api/v1/core/platform/tenants/${id}`;
const ok = (r: TestRequest) => r.flush(LOCKED);
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = `HTTP_${status}`, message = 'Câu của server') => (r: TestRequest) => r.flush({ code, message, details: {} }, { status, statusText: 'x' });
const detail = (t: PlatformTenant) => (r: TestRequest) => r.flush(tenantDetail({ tenant: t }));

const view = { open: signal(true), tenant: signal<PlatformTenant>(HAI_DANG), offline: signal(false), done: 0, dismissed: 0 };

@Component({
  imports: [LockDialogComponent],
  providers: [TenantLock],
  template: `
    <button id="mo">Mở</button>
    @if (view.open()) {
      <app-lock-dialog [tenant]="view.tenant()" [offline]="view.offline()" (done)="view.done = view.done + 1" (dismiss)="view.dismissed = view.dismissed + 1" />
    }
  `,
})
class Host {
  protected readonly view = view;
}

async function setup() {
  view.open.set(true);
  view.tenant.set(HAI_DANG);
  view.offline.set(false);
  view.done = view.dismissed = 0;
  const user = signal<{ id: string } | null>({ id: 'p1' });
  const reload = vi.fn(() => Promise.resolve());
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SessionStore, useValue: { user } },
      { provide: PlatformData, useValue: { live: { reload } } },
    ],
  });
  const f = TestBed.createComponent(Host);
  const root = f.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const ctrl = TestBed.inject(HttpTestingController);
  const toasts = TestBed.inject(ToastService);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await tick();
      f.detectChanges();
    }
  };
  await settle();
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const button = (label: string) => [...root.querySelectorAll('button')].find((b) => text(b) === label)!;
  const box = () => $<HTMLInputElement>('.cb-dialog input')!;
  const type = async (value: string) => {
    box().value = value;
    box().dispatchEvent(new Event('input'));
    await settle();
  };
  const calls = () => ctrl.match(() => true).map((r) => Object.assign(r, { line: `${r.request.method} ${r.request.url}` }));
  const one = (method: string, id?: string) => {
    const all = calls();
    expect(all.map((r) => r.line)).toEqual([`${method} ${url(id)}`]);
    return all[0];
  };
  const answer = async (act: (r: TestRequest) => void, r: TestRequest) => {
    act(r);
    await settle();
  };
  /** Gõ đúng tên rồi bấm Khóa rạp; trả lời gọi đang chờ. */
  const lock = async () => {
    await type('hai-dang');
    button('Khóa rạp').click();
    await settle();
    return one('PATCH');
  };
  const alert = () => text($('.cb-dialog [role="alert"]'));
  const said = () => toasts.toasts().map((t) => t.message);
  return { root, ctrl, toasts, user, reload, $, settle, button, box, type, calls, one, answer, lock, alert, said };
}

describe('LockDialogComponent', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  it('nói rõ dừng gì, còn gì; con trỏ ở ô gõ; chưa gõ thì chưa khóa được', async () => {
    const { $, box, button, calls, root } = await setup();
    expect([text($('.cb-dialog__title')), text($('.cb-dialog__desc'))]).toEqual([
      'Khóa Rạp Hải Đăng?',
      'Trang bán vé và quầy ngừng bán ngay, trang quản trị của rạp chỉ còn xem được. Vé đã bán vẫn soát được; đơn đang chờ thanh toán vẫn trả được và ra vé.',
    ]);
    expect(text($('.cb-dialog label'))).toBe('Gõ hai-dang để xác nhận');
    expect(text(root)).toContain('Mở khóa lại được bất cứ lúc nào, dữ liệu không mất.');
    expect([document.activeElement, button('Khóa rạp').disabled]).toEqual([box(), true]);
    expect(calls()).toEqual([]);
  });

  it.each([
    ['gõ sai', 'hai-dan', false],
    ['tên rạp chứ không phải tên miền con', 'Rạp Hải Đăng', false],
    ['khoảng trắng ở giữa', 'hai dang', false],
    ['khác chữ hoa', 'Hai-Dang', false],
    ['gõ đúng', 'hai-dang', true],
    ['dán kèm khoảng trắng, xuống dòng', ' \thai-dang\u00a0\n ', true],
  ])('%s', async (_, value, want) => {
    const { type, button, calls, $ } = await setup();
    await type(value);
    expect(button('Khóa rạp').disabled).toBe(!want);
    $('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(calls().map((r) => r.line)).toEqual(want ? [`PATCH ${url()}`] : []);
  });

  it('bấm hai lần chỉ gửi một lần; đang gửi thì không đóng, không sửa được ô gõ', async () => {
    const { type, button, settle, one, calls, box } = await setup();
    await type('hai-dang');
    const yes = button('Khóa rạp');
    yes.click();
    yes.click();
    await settle();
    const r = one('PATCH');
    expect(r.request.body).toEqual({ status: 'LOCKED' });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect([button('Khóa rạp').disabled, button('Hủy').disabled, box().readOnly, view.dismissed]).toEqual([true, true, true, 0]);
    expect(calls()).toEqual([]);
  });

  it('khóa xong: báo một lần, danh sách rạp tải lại, không đọc lại chi tiết', async () => {
    const { lock, answer, said, reload, calls } = await setup();
    await answer(ok, await lock());
    expect([view.done, view.dismissed, said(), reload.mock.calls.length, calls()]).toEqual([1, 0, ['Đã khóa Rạp Hải Đăng'], 1, []]);
  });

  it('Hủy, Esc: đóng, không gửi gì', async () => {
    const { button, settle, calls } = await setup();
    button('Hủy').click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect([view.dismissed, view.done, calls()]).toEqual([2, 0, []]);
  });

  const unknown: [string, (r: TestRequest) => void, string][] = [
    ['mất phản hồi', lose, 'Mất kết nối mạng'],
    ['máy chủ hỏng', refuse(500), 'Máy chủ đang lỗi'],
    ['SYNC_FAILED', refuse(502, 'SYNC_FAILED'), 'Dịch vụ đặt vé chưa nhận'],
  ];

  it.each(unknown)('%s mà rạp đã khóa: coi là xong', async (_, act) => {
    const { lock, answer, one, said, alert, reload } = await setup();
    await answer(act, await lock());
    expect([view.done, said()]).toEqual([0, []]);
    await answer(detail(LOCKED), one('GET'));
    expect([view.done, said(), alert(), reload.mock.calls.length]).toEqual([1, ['Đã khóa Rạp Hải Đăng'], '', 1]);
  });

  it.each(unknown)('%s mà rạp chưa khóa: nói lý do, bấm lại được ngay', async (_, act, reason) => {
    const { lock, answer, one, said, alert, button, settle, box } = await setup();
    await answer(act, await lock());
    await answer(detail(HAI_DANG), one('GET'));
    expect([view.done, said(), alert()]).toEqual([0, [], `${reason} nên chưa khóa được. ${AGAIN}`]);
    expect([box().value, button('Khóa rạp').disabled, document.activeElement]).toEqual(['hai-dang', false, button('Khóa rạp')]);
    button('Khóa rạp').click();
    await settle();
    expect(alert()).toBe('');
    await answer(ok, one('PATCH'));
    expect(view.done).toBe(1);
  });

  it('mất phản hồi, đọc lại cũng không được: nói là chưa rõ, không khẳng định chưa khóa', async () => {
    const { lock, answer, one, alert, button } = await setup();
    await answer(lose, await lock());
    await answer(lose, one('GET'));
    expect([view.done, alert(), button('Khóa rạp').disabled]).toEqual([0, `Mất kết nối mạng, chưa rõ đã khóa chưa. ${AGAIN}`, false]);
  });

  it.each([
    ['không có quyền', refuse(403), 'Tài khoản này không có quyền làm việc này.'],
    ['rạp không còn', refuse(404), 'Không tìm thấy rạp này nữa.'],
    ['từ chối khác', refuse(409, 'X'), 'Câu của server'],
    ['hết phiên: đã có hộp thoại riêng', refuse(401), ''],
  ])('%s: báo thẳng, không đọc lại', async (_, act, want) => {
    const { lock, answer, alert, calls, said, button } = await setup();
    await answer(act, await lock());
    expect([view.done, alert(), said(), calls(), button('Khóa rạp').disabled]).toEqual([0, want, [], [], false]);
  });

  describe('hai người cùng khóa', () => {
    it('người kia khóa trước lúc hộp còn mở: hộp tự đóng và nói rõ, không gửi gì', async () => {
      const { settle, said, calls } = await setup();
      view.tenant.set(LOCKED);
      await settle();
      expect([view.done, said(), calls()]).toEqual([1, ['Rạp Hải Đăng đã được khóa'], []]);
    });

    it('trang thấy rạp đã khóa trước khi có câu trả lời của mình: chỉ báo xong một lần', async () => {
      const { lock, answer, settle, said } = await setup();
      const r = await lock();
      view.tenant.set(LOCKED);
      await settle();
      expect([view.done, said()]).toEqual([0, []]);
      await answer(ok, r);
      expect([view.done, said()]).toEqual([1, ['Đã khóa Rạp Hải Đăng']]);
    });
  });

  describe('rời trang lúc đang gửi', () => {
    const walkOut = async () => {
      const t = await setup();
      const r = await t.lock();
      view.open.set(false);
      await t.settle();
      return { t, r };
    };

    it('khóa xong thì báo, danh sách rạp tải lại', async () => {
      const { t, r } = await walkOut();
      await t.answer(ok, r);
      expect([t.said(), view.done, t.reload.mock.calls.length]).toEqual([['Đã khóa Rạp Hải Đăng'], 0, 1]);
    });

    it.each([
      ['chưa khóa được', detail(HAI_DANG), 'Mất kết nối mạng nên chưa khóa được.'],
      ['chưa rõ', lose, 'Mất kết nối mạng, chưa rõ đã khóa chưa.'],
    ])('%s: thông báo giữ tới khi đóng, bấm là về đúng rạp', async (_, second, message) => {
      const { t, r } = await walkOut();
      await t.answer(lose, r);
      await t.answer(second, t.one('GET'));
      expect(t.toasts.toasts()).toMatchObject([{ title: 'Rạp Hải Đăng', message, action: 'Mở rạp', duration: 0 }]);
      const go = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      t.toasts.act(t.toasts.toasts()[0].id);
      expect(go.mock.calls).toEqual([[['/rap', 't2']]]);
    });

    it.each([
      ['đã đăng xuất', null],
      ['người khác đã đăng nhập', { id: 'p2' }],
    ])('%s: không nói gì', async (_, next) => {
      for (const act of [ok, refuse(409)]) {
        const { t, r } = await walkOut();
        t.user.set(next);
        await t.answer(act, r);
        expect(t.said()).toEqual([]);
        TestBed.resetTestingModule();
      }
    });
  });

  it('sang rạp khác lúc đang gửi: kết quả nói theo rạp cũ, không động tới hộp của rạp mới', async () => {
    const t = await setup();
    const r = await t.lock();
    view.tenant.set(tenant());
    await t.settle();
    await t.answer(ok, r);
    expect([view.done, t.said()]).toEqual([0, ['Đã khóa Rạp Hải Đăng']]);
  });

  it('mất mạng thì khóa nút, có mạng lại bấm tiếp được', async () => {
    const { type, button, settle, one } = await setup();
    await type('hai-dang');
    view.offline.set(true);
    await settle();
    expect([button('Hủy').disabled, button('Khóa rạp').disabled]).toEqual([false, true]);
    view.offline.set(false);
    await settle();
    button('Khóa rạp').click();
    await settle();
    one('PATCH');
  });

  it('tên rạp có thẻ HTML thì hiện nguyên chữ', async () => {
    const { settle, $ } = await setup();
    view.tenant.set({ ...HAI_DANG, name: '<img src=x onerror=alert(1)>' });
    await settle();
    expect([text($('.cb-dialog__title')), $('.cb-dialog img')]).toEqual(['Khóa <img src=x onerror=alert(1)>?', null]);
  });
});
