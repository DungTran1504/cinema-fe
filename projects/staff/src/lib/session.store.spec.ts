import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiError } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { AUTH, PASSWORD_URL, REFUSED, settle, TEMP, tokens } from './session.fixture';
import { SessionStore } from './session.store';
import { STAFF_APP } from './staff-app';
import { KEY, TEST_APP } from './staff-app.fixture';

/** Phiên đã đăng nhập: access A1, refresh R1. */
async function signedIn(remember = true) {
  const s = setup();
  const p = s.store.login('a@b.c', 'mat-khau', remember);
  s.ctrl.expectOne(`${AUTH}/login`).flush(tokens(1));
  await p;
  return s;
}

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  const ctrl = TestBed.inject(HttpTestingController);
  return {
    store: TestBed.inject(SessionStore),
    ctrl,
    expectRefresh: (token: string) => {
      const r = ctrl.expectOne(`${AUTH}/refresh`);
      expect(r.request.body).toEqual({ refreshToken: token });
      return r;
    },
    expectLogout: (token: string) => {
      const r = ctrl.expectOne(`${AUTH}/logout`);
      expect(r.request.body).toEqual({ refreshToken: token });
      return r;
    },
  };
}

const offline = (r: TestRequest) => r.error(new ProgressEvent('error'));
const caught = (p: Promise<unknown>) => p.then(() => undefined, (e: unknown) => e as ApiError);

function fakeLocks(request: (run: () => Promise<unknown>) => Promise<unknown>) {
  const names: string[] = [];
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: { request: (name: string, _o: object, run: () => Promise<unknown>) => (names.push(name), request(run)) },
  });
  return names;
}

describe('SessionStore', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (navigator as { locks?: unknown }).locks;
  });

  it('đăng nhập nhớ máy', async () => {
    const { store } = await signedIn(true);
    expect([localStorage.getItem(KEY), sessionStorage.getItem(KEY)]).toEqual(['R1', null]);
    expect(store.state()).toBe('in');
    expect(store.user()!.roles).toEqual(['CASHIER']);
  });

  it('không nhớ máy thì token chỉ ở sessionStorage, làm mới xong vẫn vậy', async () => {
    localStorage.setItem(KEY, 'cu');
    const { store, expectRefresh } = await signedIn(false);
    expect([localStorage.getItem(KEY), sessionStorage.getItem(KEY)]).toEqual([null, 'R1']);
    // tab khác đăng nhập có nhớ máy: không đụng token của tab đó
    localStorage.setItem(KEY, 'tab-khac');
    const p = store.refresh();
    expectRefresh('R1').flush(tokens(2));
    await p;
    expect([localStorage.getItem(KEY), sessionStorage.getItem(KEY)]).toEqual(['tab-khac', 'R2']);
  });

  it('access token không nằm trong storage', async () => {
    const { store } = await signedIn();
    expect(store.accessToken()).toBe('A1');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('A1');
  });

  it('access token còn dưới 30 giây thì coi như hết', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const { store } = await signedIn();
    vi.setSystemTime(Date.now() + 869_000);
    expect(store.accessToken()).toBe('A1');
    vi.setSystemTime(Date.now() + 2_000);
    expect(store.accessToken()).toBeNull();
  });

  it('tải lại thì khôi phục bằng refresh', async () => {
    localStorage.setItem(KEY, 'R1');
    const { store, expectRefresh } = setup();
    const p = store.ensure();
    expectRefresh('R1').flush(tokens(2));
    expect(await p).toBe('in');
    expect(store.user()!.name).toBe('Thu ngân');
    expect(store.accessToken()).toBe('A2');
    expect(localStorage.getItem(KEY)).toBe('R2');
  });

  it('chưa từng đăng nhập thì out, không gọi mạng', async () => {
    const { store, ctrl } = setup();
    expect(await store.ensure()).toBe('out');
    ctrl.verify();
  });

  it('mở trang với token đã bị thu hồi thì out, vào thẳng Đăng nhập', async () => {
    localStorage.setItem(KEY, 'R1');
    const { store, expectRefresh } = setup();
    const p = store.ensure();
    expectRefresh('R1').flush(...REFUSED);
    expect(await p).toBe('out');
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('mở trang khi mất mạng thì error, còn token; có mạng lại thì vào được', async () => {
    localStorage.setItem(KEY, 'R1');
    const { store, expectRefresh } = setup();
    const p = store.ensure();
    offline(expectRefresh('R1'));
    await settle();
    offline(expectRefresh('R1'));
    expect(await p).toBe('error');
    expect(localStorage.getItem(KEY)).toBe('R1');
    const again = store.ensure();
    expectRefresh('R1').flush(tokens(2));
    expect(await again).toBe('in');
  });

  it('gọi làm mới đồng thời chỉ một request', async () => {
    const { store, ctrl, expectRefresh } = await signedIn();
    const all = Promise.all([store.refresh(), store.refresh(), store.refresh()]);
    expectRefresh('R1').flush(tokens(2));
    expect(await all).toEqual(['A2', 'A2', 'A2']);
    ctrl.verify();
    const next = store.refresh();
    expectRefresh('R2').flush(tokens(3));
    expect(await next).toBe('A3');
  });

  it('tab khác vừa đổi token', async () => {
    const { store, expectRefresh } = await signedIn();
    const p = store.refresh();
    const r = expectRefresh('R1');
    localStorage.setItem(KEY, 'R7');
    r.flush(...REFUSED);
    await settle();
    expectRefresh('R7').flush(tokens(8));
    expect(await p).toBe('A8');
    expect(store.state()).toBe('in');
    expect(localStorage.getItem(KEY)).toBe('R8');
  });

  it('đọc token bên trong khóa', async () => {
    const { store, ctrl, expectRefresh } = await signedIn();
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    const names = fakeLocks((run) => gate.then(run));
    const p = store.refresh();
    await settle();
    ctrl.expectNone(`${AUTH}/refresh`);
    localStorage.setItem(KEY, 'R7'); // tab giữ khóa vừa xoay xong
    open();
    await settle();
    expectRefresh('R7').flush(tokens(8));
    expect(await p).toBe('A8');
    expect(names).toEqual([KEY]);
  });

  it('trình duyệt chặn khóa thì vẫn làm mới', async () => {
    const { store, expectRefresh } = await signedIn();
    fakeLocks(() => Promise.reject(new DOMException('x', 'SecurityError')));
    const p = store.refresh();
    await settle();
    expectRefresh('R1').flush(tokens(2));
    expect(await p).toBe('A2');
  });

  it.each([
    ['mất mạng', offline],
    ['502', (r: TestRequest) => r.flush('<html>', { status: 502, statusText: 'Bad Gateway' })],
  ])('mất phản hồi làm mới thì thử lại ngay một lần bằng cùng token (%s)', async (_name, lose) => {
    const { store, ctrl, expectRefresh } = await signedIn();
    const p = caught(store.refresh());
    lose(expectRefresh('R1'));
    await settle();
    expectRefresh('R1').flush(tokens(2)); // server đã xoay R1, còn trong ân hạn
    expect(await p).toBeUndefined();
    expect([store.state(), store.accessToken(), localStorage.getItem(KEY)]).toEqual(['in', 'A2', 'R2']);
    ctrl.verify();
  });

  it('server treo hết 10 giây chờ thì gửi lại ngay, còn trong 20 giây ân hạn', async () => {
    const { store, expectRefresh } = await signedIn();
    vi.useFakeTimers();
    const p = caught(store.refresh());
    expectRefresh('R1');
    await vi.advanceTimersByTimeAsync(10_000);
    expectRefresh('R1').flush(tokens(2));
    expect(await p).toBeUndefined();
    expect(store.accessToken()).toBe('A2');
  });

  it('thử lại cũng lỗi thì giữ phiên như cũ, không đăng xuất', async () => {
    const { store, ctrl, expectRefresh } = await signedIn();
    const p = caught(store.refresh());
    offline(expectRefresh('R1'));
    await settle();
    offline(expectRefresh('R1'));
    expect((await p)!.code).toBe('NETWORK');
    ctrl.verify(); // chỉ thử lại một lần
    expect(store.state()).toBe('in');
    expect(localStorage.getItem(KEY)).toBe('R1');
    const again = store.refresh();
    expectRefresh('R1').flush(tokens(2));
    expect(await again).toBe('A2');
  });

  it('thử lại bị 401 thì hết phiên', async () => {
    const { store, ctrl, expectRefresh } = await signedIn();
    const p = caught(store.refresh());
    offline(expectRefresh('R1'));
    await settle();
    expectRefresh('R1').flush(...REFUSED);
    expect((await p)!.code).toBe('SESSION_EXPIRED');
    expect([store.state(), localStorage.getItem(KEY)]).toEqual(['expired', null]);
    ctrl.verify();
  });

  it('server từ chối 4xx thì không thử lại', async () => {
    const { store, ctrl, expectRefresh } = await signedIn();
    const p = caught(store.refresh());
    expectRefresh('R1').flush({ code: 'RATE_LIMITED', message: 'x', details: {} }, { status: 429, statusText: 'x' });
    expect((await p)!.code).toBe('RATE_LIMITED');
    await settle();
    ctrl.verify();
    expect([store.state(), localStorage.getItem(KEY)]).toEqual(['in', 'R1']);
  });

  it('đã đăng xuất trong lúc chờ thì không thử lại', async () => {
    const { store, ctrl, expectRefresh, expectLogout } = await signedIn();
    const p = caught(store.refresh());
    const r = expectRefresh('R1');
    void store.logout();
    expectLogout('R1').flush(null);
    offline(r);
    expect(await p).toBeInstanceOf(ApiError);
    await settle();
    ctrl.verify();
    expect(store.state()).toBe('out');
  });

  it('refresh bị từ chối ⇒ expired', async () => {
    const { store, ctrl, expectRefresh } = await signedIn();
    const p = caught(store.refresh());
    expectRefresh('R1').flush(...REFUSED);
    expect(await p).toMatchObject({ status: 401, code: 'SESSION_EXPIRED', message: 'Phiên đăng nhập đã hết hạn' });
    expect(store.state()).toBe('expired');
    expect(store.accessToken()).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
    // token đã xoá: gọi tiếp không ra mạng
    expect((await caught(store.refresh()))!.code).toBe('SESSION_EXPIRED');
    ctrl.verify();
  });

  it('hết phiên ở tab không nhớ máy thì không xoá token của tab khác', async () => {
    const { store, expectRefresh } = await signedIn(false);
    localStorage.setItem(KEY, 'tab-khac');
    const p = caught(store.refresh());
    expectRefresh('R1').flush(...REFUSED);
    expect((await p)!.code).toBe('SESSION_EXPIRED');
    expect([localStorage.getItem(KEY), sessionStorage.getItem(KEY)]).toEqual(['tab-khac', null]);
  });

  it('đăng xuất: xoá trước, lỗi API thì bỏ qua', async () => {
    const { store, expectLogout } = await signedIn();
    const p = store.logout();
    expect([store.state(), store.user(), store.accessToken(), localStorage.getItem(KEY)]).toEqual(['out', null, null, null]);
    expectLogout('R1').error(new ProgressEvent('error'));
    await expect(p).resolves.toBeUndefined();
  });

  describe('thông báo đang treo', () => {
    const hang = async () => {
      const s = await signedIn();
      const toasts = TestBed.inject(ToastService);
      const pay = () => void toasts.show({ message: 'Bây giờ bạn trả khách 95.000 ₫', duration: 0 });
      pay();
      const signIn = async (id: string) => {
        const p = s.store.login('a@b.c', 'mat-khau', true);
        s.ctrl.expectOne(`${AUTH}/login`).flush(tokens(3, { id }));
        await p;
      };
      const expire = async () => {
        const p = caught(s.store.refresh());
        s.expectRefresh('R1').flush(...REFUSED);
        await p;
      };
      return { ...s, pay, signIn, expire, left: () => toasts.toasts().length };
    };

    it('đăng xuất thì xóa hết', async () => {
      const { store, left } = await hang();
      void store.logout();
      expect(left()).toBe(0);
    });

    it('hiện muộn sau khi đăng xuất: người đó vào lại vẫn đọc được, người khác vào thì xóa', async () => {
      const { store, pay, signIn, left } = await hang();
      void store.logout();
      pay();
      await signIn('u1');
      expect(left()).toBe(1);
      await signIn('u2');
      expect(left()).toBe(0);
    });

    it('hết phiên: cùng người vào lại thì còn, người khác vào thì xóa', async () => {
      const a = await hang();
      await a.expire();
      await a.signIn('u1');
      expect(a.left()).toBe(1);
      TestBed.resetTestingModule();
      const b = await hang();
      await b.expire();
      await b.signIn('u2');
      expect(b.left()).toBe(0);
    });

    it('làm mới phiên mà tab khác đã đăng nhập người khác thì xóa; vẫn người đó thì để nguyên', async () => {
      const { store, expectRefresh, left } = await hang();
      const again = store.refresh();
      expectRefresh('R1').flush(tokens(2));
      await again;
      expect(left()).toBe(1);
      const other = store.refresh();
      expectRefresh('R2').flush(tokens(4, { id: 'u2' }));
      await other;
      expect(left()).toBe(0);
    });
  });

  it('đăng xuất trong lúc đang làm mới thì không vào lại', async () => {
    const { store, expectRefresh, expectLogout } = await signedIn();
    const p = caught(store.refresh());
    const r = expectRefresh('R1');
    void store.logout();
    expectLogout('R1').flush(null);
    r.flush(tokens(2));
    expect((await p)!.code).toBe('SESSION_EXPIRED');
    expect([store.state(), store.user(), store.accessToken(), localStorage.getItem(KEY)]).toEqual(['out', null, null, null]);
    expectLogout('R2'); // token về muộn bị thu hồi luôn
  });

  it('đã đăng xuất mà trang cũ còn gọi API thì không báo hết phiên', async () => {
    const { store, ctrl, expectLogout } = await signedIn();
    void store.logout();
    expectLogout('R1').flush(null);
    expect((await caught(store.refresh()))!.code).toBe('SESSION_EXPIRED');
    expect(store.state()).toBe('out');
    ctrl.verify();
  });

  it('đăng xuất trong lúc chờ khóa: không gọi mạng, không báo hết phiên', async () => {
    const { store, ctrl, expectLogout } = await signedIn();
    let open!: () => void;
    const gate = new Promise<void>((r) => (open = r));
    fakeLocks((run) => gate.then(run));
    const p = caught(store.refresh());
    void store.logout();
    expectLogout('R1').flush(null);
    open();
    expect((await p)!.code).toBe('SESSION_EXPIRED');
    expect(store.state()).toBe('out');
    ctrl.verify();
  });

  it('tab khác đăng xuất trong lúc đang làm mới thì không ghi lại token', async () => {
    const { store, expectRefresh, expectLogout } = await signedIn();
    const p = caught(store.refresh());
    localStorage.removeItem(KEY);
    expectRefresh('R1').flush(tokens(2));
    expect((await p)!.code).toBe('SESSION_EXPIRED');
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(store.state()).toBe('expired');
    expectLogout('R2');
  });

  it('tab kia vừa xoay thì không thu hồi token của nó', async () => {
    const { store, ctrl, expectRefresh } = await signedIn();
    const p = store.refresh();
    const r = expectRefresh('R1');
    localStorage.setItem(KEY, 'R7'); // tab kia xoay cùng token trong lúc chờ, cùng một phiên
    r.flush(tokens(2));
    await settle();
    ctrl.expectNone(`${AUTH}/logout`);
    expectRefresh('R7').flush(tokens(8));
    expect(await p).toBe('A8');
    expect([store.state(), localStorage.getItem(KEY)]).toEqual(['in', 'R8']);
    ctrl.verify();
  });

  it('đăng nhập lại trong lúc lần làm mới cũ còn chạy', async () => {
    const { store, ctrl, expectRefresh, expectLogout } = await signedIn();
    const old = caught(store.refresh());
    const r = expectRefresh('R1');
    void store.logout();
    expectLogout('R1').flush(null);
    const p = store.login('b@b.c', 'mat-khau', true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(5, { id: 'u5' }));
    await p;
    const fresh = store.refresh(); // không dùng chung với lần cũ
    expectRefresh('R5').flush(tokens(6, { id: 'u5' }));
    expect(await fresh).toBe('A6');
    r.flush(tokens(2));
    expect((await old)!.code).toBe('SESSION_EXPIRED');
    expect([store.state(), store.user()!.id, store.accessToken(), localStorage.getItem(KEY)]).toEqual(['in', 'u5', 'A6', 'R6']);
  });

  it('đã đăng nhập lại thì token về muộn của phiên cũ vẫn bị thu hồi', async () => {
    const { store, ctrl, expectRefresh, expectLogout } = await signedIn();
    const old = caught(store.refresh());
    const r = expectRefresh('R1');
    const p = store.login('b@b.c', 'mat-khau', true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(5, { id: 'u5' }));
    await p;
    r.flush(tokens(2));
    expect((await old)!.code).toBe('SESSION_EXPIRED');
    expectLogout('R2');
    expect([store.state(), localStorage.getItem(KEY)]).toEqual(['in', 'R5']);
  });

  it('tài khoản nền tảng bị từ chối', async () => {
    const { store, ctrl, expectLogout } = setup();
    const p = caught(store.login('a@b.c', 'mat-khau', true));
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { tenantId: null, roles: ['PLATFORM_ADMIN'] }));
    expect(await p).toMatchObject({
      status: 403,
      code: 'NOT_STAFF',
      message: 'Tài khoản này không thuộc rạp nào. Bạn đăng nhập ở trang quản trị nền tảng nhé.',
    });
    expectLogout('R1');
    expect([store.state(), localStorage.getItem(KEY)]).toEqual(['unknown', null]);
  });

  it('app từ chối tài khoản: thu hồi phiên vừa tạo, báo lý do của app', async () => {
    localStorage.setItem(KEY, 'R7');
    const refuse = vi.fn(() => 'Tài khoản này là của một rạp.');
    TestBed.configureTestingModule({ providers: [{ provide: STAFF_APP, useValue: { ...TEST_APP, refuse } }] });
    const { store, ctrl, expectLogout } = setup();
    const p = caught(store.login('a@b.c', 'mat-khau', true));
    const r = tokens(1);
    ctrl.expectOne(`${AUTH}/login`).flush(r);
    expect(await p).toMatchObject({ status: 403, message: 'Tài khoản này là của một rạp.' });
    expect(refuse).toHaveBeenCalledExactlyOnceWith(r.user);
    expectLogout('R1');
    // phiên đang nhớ trên máy không bị đụng tới
    expect([store.state(), store.user(), localStorage.getItem(KEY)]).toEqual(['unknown', null, 'R7']);
  });

  it('mỗi app một khóa storage', async () => {
    const names = fakeLocks((run) => run());
    localStorage.setItem(KEY, 'R7');
    TestBed.configureTestingModule({ providers: [{ provide: STAFF_APP, useValue: { ...TEST_APP, storageKey: 'cb-khac' } }] });
    const { store, ctrl, expectRefresh, expectLogout } = setup();
    // token của app kia không phải của mình
    expect(await store.ensure()).toBe('out');
    const p = store.login('a@b.c', 'mat-khau', true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(1));
    await p;
    const next = store.refresh();
    expectRefresh('R1').flush(tokens(2));
    await next;
    expect([localStorage.getItem('cb-khac'), localStorage.getItem(KEY), names]).toEqual(['R2', 'R7', ['cb-khac']]);
    void store.logout();
    expectLogout('R2');
    expect([localStorage.getItem('cb-khac'), localStorage.getItem(KEY)]).toEqual([null, 'R7']);
  });

  it('storage bị chặn vẫn đăng nhập được', async () => {
    for (const m of ['getItem', 'setItem', 'removeItem'] as const)
      vi.spyOn(Storage.prototype, m).mockImplementation(() => {
        throw new DOMException('x', 'SecurityError');
      });
    const { store, expectRefresh, expectLogout } = await signedIn();
    expect(store.state()).toBe('in');
    // vẫn làm mới được tới khi đóng trang
    const p = store.refresh();
    expectRefresh('R1').flush(tokens(2));
    expect(await p).toBe('A2');
    void store.logout();
    expectLogout('R2');
    expect(await store.ensure()).toBe('out');
  });

  describe('đổi mật khẩu', () => {
    /** Gửi lời gọi đổi mật khẩu; phiên mới là tokens(9). */
    const change = (s: Awaited<ReturnType<typeof signedIn>>) => {
      const done = caught(s.store.changePassword('tam', 'mat-khau-moi'));
      const r = s.ctrl.expectOne(PASSWORD_URL);
      expect(r.request.body).toEqual({ currentPassword: 'tam', newPassword: 'mat-khau-moi' });
      return { done, r };
    };

    it('mật khẩu tạm thì phải đổi; đổi xong dùng cả hai token mới, đủ vai trò, vẫn nhớ máy', async () => {
      const s = setup();
      expect(s.store.mustChange()).toBe(false);
      const p = s.store.login('a@b.c', 'tam', true);
      s.ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, TEMP));
      await p;
      expect([s.store.state(), s.store.mustChange()]).toEqual(['in', true]);
      const { done, r } = change(s);
      r.flush(tokens(9));
      expect(await done).toBeUndefined();
      expect([s.store.accessToken(), localStorage.getItem(KEY), sessionStorage.getItem(KEY)]).toEqual(['A9', 'R9', null]);
      expect([s.store.state(), s.store.mustChange(), s.store.user()!.roles]).toEqual(['in', false, ['CASHIER']]);
      const next = s.store.refresh();
      s.expectRefresh('R9').flush(tokens(10));
      expect(await next).toBe('A10');
    });

    it('không nhớ máy thì token mới vẫn chỉ ở sessionStorage, không đụng token của tab khác', async () => {
      const s = await signedIn(false);
      localStorage.setItem(KEY, 'tab-khac');
      const { done, r } = change(s);
      r.flush(tokens(9));
      expect(await done).toBeUndefined();
      expect([localStorage.getItem(KEY), sessionStorage.getItem(KEY)]).toEqual(['tab-khac', 'R9']);
    });

    it('server từ chối thì giữ nguyên phiên', async () => {
      const s = await signedIn();
      const { done, r } = change(s);
      r.flush({ code: 'WRONG_PASSWORD', message: 'x', details: {} }, { status: 400, statusText: 'x' });
      expect((await done)!.code).toBe('WRONG_PASSWORD');
      expect([s.store.state(), s.store.accessToken(), localStorage.getItem(KEY)]).toEqual(['in', 'A1', 'R1']);
    });

    it('đang làm mới token mà đổi mật khẩu thì token cũ về muộn không đè', async () => {
      const s = await signedIn();
      const old = s.store.refresh();
      const late = s.expectRefresh('R1');
      const { done, r } = change(s);
      r.flush(tokens(9));
      expect(await done).toBeUndefined();
      late.flush(tokens(2, TEMP));
      await settle();
      expect([localStorage.getItem(KEY), s.store.accessToken(), s.store.mustChange()]).toEqual(['R9', 'A9', false]);
      // lời gọi đang chờ lượt làm mới đó đi tiếp bằng phiên mới
      s.expectRefresh('R9').flush(tokens(10));
      expect(await old).toBe('A10');
      s.ctrl.verify();
    });

    it('lượt làm mới bị từ chối trước khi có phản hồi đổi mật khẩu: vẫn nhận phiên mới, đúng chỗ lưu cũ', async () => {
      const s = await signedIn(false);
      const old = caught(s.store.refresh());
      const late = s.expectRefresh('R1');
      const { done, r } = change(s);
      late.flush(...REFUSED);
      expect((await old)!.code).toBe('SESSION_EXPIRED');
      r.flush(tokens(9));
      expect(await done).toBeUndefined();
      expect([s.store.state(), s.store.accessToken(), localStorage.getItem(KEY), sessionStorage.getItem(KEY)]).toEqual(['in', 'A9', null, 'R9']);
    });

    it('đã đăng xuất trong lúc chờ thì bỏ phiên vừa nhận', async () => {
      const s = await signedIn();
      const { done, r } = change(s);
      void s.store.logout();
      s.expectLogout('R1').flush(null);
      r.flush(tokens(9));
      expect((await done)!.code).toBe('SESSION_EXPIRED');
      s.expectLogout('R9');
      expect([s.store.state(), s.store.user(), localStorage.getItem(KEY)]).toEqual(['out', null, null]);
    });

    it('tab khác cùng nhớ máy dùng tiếp được phiên mới', async () => {
      const s = await signedIn();
      const other = TestBed.runInInjectionContext(() => new SessionStore());
      const opened = other.ensure();
      s.expectRefresh('R1').flush(tokens(2));
      expect(await opened).toBe('in');
      // tab kia làm mới đúng lúc server vừa đổi xong
      const refused = caught(other.refresh());
      const { done, r } = change(s);
      s.expectRefresh('R2').flush(...REFUSED);
      expect((await refused)!.code).toBe('SESSION_EXPIRED');
      r.flush(tokens(9));
      expect(await done).toBeUndefined();
      expect([other.state(), localStorage.getItem(KEY)]).toEqual(['expired', 'R9']);
      // hộp hết phiên gọi ensure()
      const again = other.ensure();
      s.expectRefresh('R9').flush(tokens(10));
      expect([await again, other.accessToken(), localStorage.getItem(KEY)]).toEqual(['in', 'A10', 'R10']);
      s.ctrl.verify();
    });
  });
});
