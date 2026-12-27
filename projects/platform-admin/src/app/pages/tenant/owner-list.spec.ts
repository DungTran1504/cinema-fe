import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { provideLocationMocks } from '@angular/common/testing';
import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { StaffMember } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { settle as tick } from '@cinema/staff/testing';
import { ToastService } from '@cinema/ui';
import { map } from 'rxjs';
import { owner } from '../../core/platform.fixture';
import { OwnerListComponent } from './owner-list';

const SECRET = 'Kx7mPq2RtW';
const SEEN = '2026-12-20T03:00:00Z';
const SEN = owner();
const HO = owner({ id: 'o2', name: 'Hồ Bảo Trân', email: 'tran.ho@example.com', mustChangePassword: false, tempPasswordExpiresAt: null, lastSeenAt: SEEN });
const WARN = 'Mật khẩu cũ và mọi phiên đang mở của người này hết dùng ngay.';
const REISSUE = 'Cấp lại mật khẩu tạm';
const LOST = 'chưa rõ đã cấp chưa. Mật khẩu cũ có thể đã hết dùng, bạn cấp lại để lấy mật khẩu mới nhé.';

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const url = (user = 'o1', id = 't1') => `/api/v1/core/platform/tenants/${id}/owners/${user}/temp-password`;
const ok = (o: StaffMember = SEN) => (r: TestRequest) => r.flush({ ...o, mustChangePassword: true, tempPassword: SECRET });
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = `HTTP_${status}`, message = 'Câu của server') => (r: TestRequest) => r.flush({ code, message, details: {} }, { status, statusText: 'x' });

const view = { open: signal(true), id: signal('t1'), owners: signal<StaffMember[]>([]), offline: signal(false), changed: 0 };

@Component({
  imports: [OwnerListComponent],
  template: `
    @if (view.open()) {
      <app-owner-list [tenantId]="view.id()" [owners]="view.owners()" [ask]="ask()" [offline]="view.offline()" (changed)="view.changed = view.changed + 1" />
    }
  `,
})
class Host {
  protected readonly view = view;
  protected readonly ask = toSignal(inject(ActivatedRoute).queryParamMap.pipe(map((q) => q.get('cap-lai') === '1')), { requireSync: true });
}

async function setup({ owners = [SEN], at = '/rap/t1' }: { owners?: StaffMember[]; at?: string } = {}) {
  view.open.set(true);
  view.id.set('t1');
  view.owners.set(owners);
  view.offline.set(false);
  view.changed = 0;
  const user = signal<{ id: string } | null>({ id: 'p1' });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'rap/:id', component: Host }]),
      provideLocationMocks(),
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: SessionStore, useValue: { user } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const root = harness.fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const ctrl = TestBed.inject(HttpTestingController);
  const toasts = TestBed.inject(ToastService);
  const router = TestBed.inject(Router);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await tick();
      harness.detectChanges();
    }
  };
  await harness.navigateByUrl(at);
  await settle();

  const rows = () => [...root.querySelectorAll('li')].map((li) => [...li.children].map(text).join(' ') || text(li));
  const button = (label: string) => [...($('.cb-dialog') ?? root).querySelectorAll('button')].find((b) => text(b) === label || b.getAttribute('aria-label') === label);
  const press = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled]).toEqual([label, false]);
    b!.focus();
    b!.click();
    await settle();
  };
  const post = (user?: string, id?: string) => {
    const all = ctrl.match(() => true);
    expect(all.map((r) => `${r.request.method} ${r.request.url}`)).toEqual([`POST ${url(user, id)}`]);
    return all[0];
  };
  const none = () => expect(ctrl.match(() => true).map((r) => r.request.url)).toEqual([]);
  const answer = async (act: (r: TestRequest) => void, r = post()) => {
    act(r);
    await settle();
  };
  /** Bấm ở dòng của một người, đồng ý; chưa trả lời. */
  const reissue = async (name = SEN.name) => {
    await press(`Cấp lại mật khẩu tạm cho ${name}`);
    await press(REISSUE);
  };
  const dialog = () => [text($('.cb-dialog__title')), text($('.cb-dialog__desc'))];
  const said = () => toasts.toasts().map((t) => t.message);
  const leave = async () => {
    view.open.set(false);
    await settle();
  };
  const leaked = () =>
    [document.documentElement.outerHTML, ...[...document.querySelectorAll('input')].map((i) => i.value), router.url, JSON.stringify([history.state, { ...localStorage }, { ...sessionStorage }, toasts.toasts()])].some((s) => s.includes(SECRET));
  return { harness, root, ctrl, toasts, router, user, $, settle, rows, button, press, post, none, answer, reissue, dialog, said, leave, leaked };
}

describe('OwnerListComponent', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
  });

  it('mỗi chủ rạp một dòng, ai chưa đổi mật khẩu tạm thì ghi rõ', async () => {
    const { rows, button } = await setup({ owners: [HO, SEN] });
    expect(rows()).toEqual([
      `Hồ Bảo Trân · tran.ho@example.com ${REISSUE}`,
      `Trần Sen · chu-rap@sen-hong.example.com Chờ đổi mật khẩu ${REISSUE}`,
    ]);
    expect(button('Cấp lại mật khẩu tạm cho Hồ Bảo Trân')).toBeDefined();
  });

  it('tài khoản đang khóa thì ghi Đã khóa, không có nút cấp lại; không có chủ rạp nào là gạch', async () => {
    expect((await setup({ owners: [owner({ active: false })] })).rows()).toEqual(['Trần Sen · chu-rap@sen-hong.example.com Đã khóa']);
    TestBed.resetTestingModule();
    expect((await setup({ owners: [] })).rows()).toEqual(['—']);
  });

  it('hỏi rồi mới gửi; Hủy thì thôi', async () => {
    const { press, dialog, none } = await setup({ owners: [HO] });
    await press('Cấp lại mật khẩu tạm cho Hồ Bảo Trân');
    expect(dialog()).toEqual(['Cấp lại mật khẩu cho Hồ Bảo Trân?', WARN]);
    expect(text(document.activeElement)).toBe('Hủy');
    await press('Hủy');
    expect(dialog()).toEqual(['', '']);
    none();
  });

  it('bấm hai lần chỉ gửi một lần, đang gửi thì hộp không đóng được', async () => {
    const { press, button, settle, post, none, dialog } = await setup();
    await press('Cấp lại mật khẩu tạm cho Trần Sen');
    const yes = button(REISSUE)!;
    yes.click();
    yes.click();
    await settle();
    post();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await settle();
    expect([dialog()[0], yes.disabled, button('Hủy')!.disabled]).toEqual(['Cấp lại mật khẩu cho Trần Sen?', true, true]);
    none();
  });

  it('xong: hiện mật khẩu một lần để gửi cho chủ rạp; đóng là mất hẳn, focus về nút của người đó', async () => {
    const { reissue, answer, post, dialog, $, press, leaked, said, button, leave } = await setup({ owners: [SEN, HO] });
    await reissue('Hồ Bảo Trân');
    await answer(ok(HO), post('o2'));
    expect(dialog()).toEqual(['Mật khẩu tạm của Hồ Bảo Trân', 'Gửi cho chủ rạp cùng email đăng nhập tran.ho@example.com. Mật khẩu có hiệu lực 48 giờ.']);
    expect([$<HTMLInputElement>('input')!.value, view.changed]).toEqual([SECRET, 1]);
    await press('Đóng');
    expect([dialog()[0], leaked(), said(), document.activeElement]).toEqual(['', false, [], button('Cấp lại mật khẩu tạm cho Hồ Bảo Trân')]);
    await leave();
    expect(said()).toEqual([]);
  });

  describe('?cap-lai=1', () => {
    const at = '/rap/t1?cap-lai=1';
    const INVITE = ['Cấp lại mật khẩu cho Trần Sen?', `Rạp đã được tạo nhưng chưa ai thấy mật khẩu tạm. ${WARN}`];

    it('mở sẵn hộp hỏi, xóa khỏi địa chỉ mà không thêm bước lịch sử; chưa đồng ý thì chưa gửi', async () => {
      const { dialog, router, none, press, button } = await setup({ at });
      expect([dialog(), router.url]).toEqual([INVITE, '/rap/t1']);
      expect((TestBed.inject(Location) as unknown as { urlChanges: string[] }).urlChanges.at(-1)).toBe('replace: /rap/t1');
      none();
      await press('Hủy');
      expect([dialog()[0], document.activeElement]).toEqual(['', button('Cấp lại mật khẩu tạm cho Trần Sen')]);
    });

    it('giữ nguyên các phần khác của địa chỉ', async () => {
      expect((await setup({ at: '/rap/t1?a=1&cap-lai=1' })).router.url).toBe('/rap/t1?a=1');
    });

    it('nhiều chủ rạp: hỏi đúng người chưa đăng nhập lần nào', async () => {
      const { dialog, press, post } = await setup({ at, owners: [HO, SEN] });
      expect(dialog()).toEqual(INVITE);
      await press(REISSUE);
      post('o1');
    });

    it.each([
      ['đã đổi mật khẩu', [HO], ['Chủ rạp đã đăng nhập rồi, không cần cấp lại mật khẩu tạm.']],
      ['đã đăng nhập bằng mật khẩu tạm, chưa đổi', [owner({ lastSeenAt: SEEN })], ['Chủ rạp đã đăng nhập rồi, không cần cấp lại mật khẩu tạm.']],
      ['hai người cùng chưa đăng nhập', [SEN, owner({ id: 'o3' })], ['Rạp có 2 chủ rạp chưa đăng nhập lần nào. Bạn bấm Cấp lại mật khẩu tạm ở đúng người nhé.']],
      ['đang khóa', [owner({ active: false })], []],
    ])('%s: không mời, nói vì sao, địa chỉ vẫn sạch', async (_, owners, want) => {
      const { dialog, router, said } = await setup({ at, owners });
      expect([dialog(), router.url, said()]).toEqual([['', ''], '/rap/t1', want]);
    });

    it('bấm lại lời nhắc khi đang ở đúng trang thì hộp mở lại', async () => {
      const { dialog, press, harness, settle, router } = await setup({ at });
      await press('Hủy');
      await harness.navigateByUrl(at);
      await settle();
      expect([dialog(), router.url]).toEqual([INVITE, '/rap/t1']);
    });

    it('đang hiện mật khẩu vừa cấp thì không đè lên', async () => {
      const { reissue, answer, dialog, harness, settle, press } = await setup();
      await reissue();
      await answer(ok());
      await harness.navigateByUrl(at);
      await settle();
      expect(dialog()[0]).toBe('Mật khẩu tạm của Trần Sen');
      await press('Đóng');
      expect(dialog()[0]).toBe('');
    });
  });

  describe('chưa cấp được', () => {
    it.each([
      [409, 'STAFF_LOCKED', 'Tài khoản đang khóa. Mở khóa trước rồi cấp mật khẩu nhé.', 'Tài khoản đang khóa. Mở khóa trước rồi cấp mật khẩu nhé.'],
      [404, 'NOT_FOUND', 'Không tìm thấy', 'Không tìm thấy chủ rạp này nữa.'],
      [403, 'FORBIDDEN', 'Không có quyền', 'Tài khoản này không có quyền làm việc này.'],
    ])('bị từ chối %i %s: đóng hộp, nói lý do, tải lại danh sách', async (status, code, message, want) => {
      const { reissue, answer, dialog, said, button } = await setup();
      await reissue();
      await answer(refuse(status, code, message));
      expect([dialog()[0], said(), view.changed]).toEqual(['', [want], 1]);
      expect(document.activeElement).toBe(button('Cấp lại mật khẩu tạm cho Trần Sen'));
    });

    it.each([
      ['mất mạng', lose, 'Mất kết nối mạng'],
      ['server hỏng giữa chừng', refuse(500), 'Máy chủ đang lỗi'],
      ['thân trả lời hỏng', (r: TestRequest) => r.error(new ProgressEvent('error'), { status: 200, statusText: 'OK' }), 'Máy chủ đang lỗi'],
    ])('mất phản hồi (%s): nói mật khẩu cũ có thể đã hết dùng, mời cấp lại ngay', async (_, act, why) => {
      const { reissue, answer, dialog, press, $, said } = await setup();
      await reissue();
      await answer(act);
      expect([dialog(), view.changed]).toEqual([['Chưa nhận được mật khẩu tạm của Trần Sen', `${why}, ${LOST}`], 1]);
      expect(text(document.activeElement)).toBe(REISSUE);
      await press(REISSUE);
      await answer(ok());
      expect([dialog()[0], $<HTMLInputElement>('input')!.value, said()]).toEqual(['Mật khẩu tạm của Trần Sen', SECRET, []]);
    });

    it('mất phản hồi rồi chọn Để sau: đóng hộp, không gửi thêm', async () => {
      const { reissue, answer, press, dialog, none } = await setup();
      await reissue();
      await answer(lose);
      await press('Để sau');
      expect(dialog()[0]).toBe('');
      none();
    });

    it('hết phiên: hộp còn nguyên để bấm lại, không báo gì thêm', async () => {
      const { reissue, answer, dialog, said, press } = await setup();
      await reissue();
      await answer(refuse(401));
      expect([dialog()[0], said(), view.changed]).toEqual(['Cấp lại mật khẩu cho Trần Sen?', [], 0]);
      await press(REISSUE);
    });
  });

  describe('rời trang giữa chừng', () => {
    const DONE = 'Đã cấp mật khẩu tạm mới cho Trần Sen nhưng chưa ai thấy. Mật khẩu cũ đã hết dùng, bạn mở rạp rồi cấp lại nhé.';
    const MAYBE = 'Chưa rõ đã cấp lại mật khẩu cho Trần Sen chưa. Mật khẩu cũ có thể đã hết dùng, bạn mở rạp rồi cấp lại nhé.';
    const walkOut = async () => {
      const t = await setup();
      await t.reissue();
      const r = t.post();
      await t.leave();
      return { t, r };
    };

    it.each([
      ['đã cấp xong', ok(), DONE],
      ['mất phản hồi', lose, MAYBE],
      ['bị từ chối', refuse(409, 'STAFF_LOCKED'), 'Chưa cấp lại được mật khẩu cho Trần Sen. Câu của server'],
    ])('%s: thông báo giữ tới khi đóng, không có mật khẩu, bấm là về đúng rạp', async (_, act, want) => {
      const { t, r } = await walkOut();
      await t.answer(act, r);
      expect(t.toasts.toasts()).toMatchObject([{ message: want, action: 'Mở rạp', duration: 0 }]);
      expect([t.leaked(), view.changed]).toEqual([false, 0]);
      const go = vi.spyOn(t.router, 'navigate');
      t.toasts.act(t.toasts.toasts()[0].id);
      expect(go.mock.calls).toEqual([[['/rap', 't1']]]);
    });

    it('hết phiên thì đã có hộp thoại riêng', async () => {
      const { t, r } = await walkOut();
      await t.answer(refuse(401), r);
      expect(t.said()).toEqual([]);
    });

    it.each([
      ['đã đăng xuất', null],
      ['người khác đã đăng nhập', { id: 'p2' }],
    ])('%s: không nói gì', async (_, next) => {
      for (const act of [ok(), lose, refuse(409)]) {
        const { t, r } = await walkOut();
        t.user.set(next);
        await t.answer(act, r);
        expect([t.said(), t.leaked()]).toEqual([[], false]);
        TestBed.resetTestingModule();
      }
    });

    it('hộp mật khẩu còn mở mà rời trang: nhắc cách lấy mật khẩu khác', async () => {
      const t = await setup();
      await t.reissue();
      await t.answer(ok());
      const list = t.harness.fixture.debugElement.query(By.directive(OwnerListComponent)).componentInstance as unknown as { state: () => object };
      expect(JSON.stringify(list.state())).toContain(SECRET);
      await t.leave();
      expect(list.state()).toEqual({});
      expect(t.toasts.toasts()).toMatchObject([{ message: 'Đã cấp mật khẩu tạm mới cho Trần Sen. Nếu chưa kịp chép thì bạn mở rạp rồi cấp lại nhé.', action: 'Mở rạp', duration: 0 }]);
      expect(t.leaked()).toBe(false);
    });

    it('còn hộp chưa rõ kết quả mà rời trang: lời nhắc đi theo; mới hỏi mà chưa gửi thì không', async () => {
      const t = await setup();
      await t.reissue();
      await t.answer(lose);
      await t.leave();
      expect(t.said()).toEqual([MAYBE]);
      t.toasts.clear();
      view.open.set(true);
      await t.settle();
      await t.press('Cấp lại mật khẩu tạm cho Trần Sen');
      await t.leave();
      expect(t.said()).toEqual([]);
    });

    it('bấm cấp lại lần nữa rồi rời trang: chỉ một thông báo, theo kết quả', async () => {
      const t = await setup();
      await t.reissue();
      await t.answer(lose);
      await t.press(REISSUE);
      const r = t.post();
      await t.leave();
      expect(t.said()).toEqual([]);
      await t.answer(ok(), r);
      expect(t.said()).toEqual([DONE]);
    });

    it('đăng xuất khi hộp mật khẩu còn mở: mất ngay, không nhắc gì', async () => {
      const t = await setup();
      await t.reissue();
      await t.answer(ok());
      t.user.set(null);
      await t.settle();
      expect([t.dialog()[0], t.leaked()]).toEqual(['', false]);
      await t.leave();
      expect(t.said()).toEqual([]);
    });

    it('sang rạp khác khi đang gửi: mật khẩu không hiện ở rạp mới, rạp mới cấp được ngay', async () => {
      const t = await setup();
      await t.reissue();
      const r = t.post();
      view.id.set('t2');
      view.owners.set([HO]);
      await t.settle();
      expect(t.dialog()[0]).toBe('');
      await t.answer(ok(), r);
      expect([t.dialog()[0], t.leaked(), t.said(), view.changed]).toEqual(['', false, [DONE], 0]);
      await t.reissue('Hồ Bảo Trân');
      await t.answer(ok(HO), t.post('o2', 't2'));
      expect(t.dialog()[0]).toBe('Mật khẩu tạm của Hồ Bảo Trân');
    });
  });

  it('danh sách tự làm mới: hộp đang mở và focus ở nguyên', async () => {
    const { press, settle, dialog } = await setup();
    await press('Cấp lại mật khẩu tạm cho Trần Sen');
    const [box, focus] = [document.querySelector('.cb-dialog'), document.activeElement];
    view.owners.set([owner({ tempPasswordExpiresAt: null }), HO]);
    await settle();
    expect([dialog()[0], document.querySelector('.cb-dialog'), document.activeElement]).toEqual(['Cấp lại mật khẩu cho Trần Sen?', box, focus]);
  });

  it('mất mạng thì khóa nút cấp lại, kể cả trong hộp đang mở; có mạng lại thì bấm tiếp được', async () => {
    const { button, settle, press, post } = await setup();
    await press('Cấp lại mật khẩu tạm cho Trần Sen');
    view.offline.set(true);
    await settle();
    expect(['Hủy', REISSUE].map((l) => button(l)!.disabled)).toEqual([false, true]);
    view.offline.set(false);
    await settle();
    await press(REISSUE);
    post();
    TestBed.resetTestingModule();
    const again = await setup();
    view.offline.set(true);
    await again.settle();
    expect(again.button('Cấp lại mật khẩu tạm cho Trần Sen')!.disabled).toBe(true);
  });
});
