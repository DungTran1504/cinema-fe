import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AUTH_SESSION, ServerClock, staffAuthInterceptor, StaffMember, StaffRole } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { routes } from '../../app.routes';
import { RapStore } from '../../core/rap.store';
import { AUTH, CINEMAS_URL, flushRap, flushStart, KEY, TENANT, TENANT_URL, tokens } from '../../core/session.fixture';
import { SessionStore } from '../../core/session.store';
import { LiveData } from '../../shared/live-data';
import { Q1, TD } from '../rooms/rooms.fixture';
import { ANH, DUYEN, HAI, issued, member, OWNER, SECRET, STAFF_URL, VIET } from './staff.fixture';
import { StaffPage } from './staff.page';

const ALL = [OWNER, VIET, ANH, HAI, DUYEN];
const REISSUE = `${STAFF_URL}/s6/temp-password`;
const EVERY = 60_000;
const OTHER = 'Zz9Yy8Xx7W';

@Component({ template: '' })
class Blank {}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = 'X', message = 'x') => (r: TestRequest) => r.flush({ code, message, details: {} }, { status, statusText: 'x' });
const setOnLine = (v: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};

async function setup() {
  TestBed.configureTestingModule({
    providers: [provideRouter([{ path: 'nhan-vien', component: StaffPage }, { path: '**', component: Blank }]), provideHttpClient(), provideHttpClientTesting()],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const rap = TestBed.inject(RapStore);
  const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles: ['TENANT_OWNER'], name: 'Lâm Hà' }));
  await login;
  const load = rap.load();
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush([Q1, TD]);
  await load;

  const root = harness.fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await harness.fixture.whenStable();
    }
  };
  const one = (url: string, method = 'GET') => {
    const list = ctrl.match((r) => r.method === method && r.url === url);
    expect(list.map((r) => `${r.request.method} ${r.request.url}`)).toEqual([`${method} ${url}`]);
    return list[0];
  };
  const after = async (act: (r: TestRequest) => void, r: TestRequest) => {
    act(r);
    await settle();
  };
  /** Trả lời một lượt tải của trang: nhân viên và cụm. */
  const reply = async (all: StaffMember[] = ALL) => {
    ctrl.match((r) => r.url === CINEMAS_URL).forEach((r) => r.flush([Q1, TD]));
    await after((r) => r.flush(all), one(STAFF_URL));
  };
  /** Trả lời lượt xem danh sách của hộp mời. */
  const list = (all: StaffMember[]) => after((r) => r.flush(all), one(STAFF_URL));
  const goto = async () => {
    await harness.navigateByUrl('/nhan-vien');
    await settle();
  };
  const boot = async (all?: StaffMember[]) => {
    await goto();
    await reply(all);
  };
  const beat = async (ms = EVERY) => {
    vi.advanceTimersByTime(ms);
    await settle();
  };
  const rows = () => $$('tbody tr');
  const row = (name: string) => rows().find((r) => text(r.querySelector('b')) === name)!;
  const cells = (name: string) => [...row(name).querySelectorAll('td')].map(text);
  const acts = (name: string) => [...row(name).querySelectorAll('button')].map(text);
  const top = () => $$('.cb-dialog').at(-1);
  const title = () => text(top()?.querySelector('.cb-dialog__title'));
  const button = (label: string, inside: HTMLElement = top() ?? root) => [...inside.querySelectorAll('button')].find((b) => text(b) === label);
  const press = async (b: HTMLButtonElement | undefined) => {
    expect([!!b, b?.disabled]).toEqual([true, false]);
    b!.focus();
    b!.click();
    await settle();
  };
  const type = async (label: string, value: string) => {
    const el = $$('.cb-field').find((f) => text(f.querySelector('label')) === label)!.querySelector('input')!;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const pick = async (label: string) => {
    $$<HTMLButtonElement>('.ad-pick').find((b) => text(b.querySelector('b') ?? b) === label)!.click();
    await settle();
  };
  /** Mở hộp mời, điền xong và bấm Tạo tài khoản. */
  const invite = async () => {
    await press(button('Mời nhân viên'));
    await type('Họ tên', 'Lê Duyên');
    await type('Email', DUYEN.email);
    await pick('Soát vé');
    await pick('Mây Xanh Thủ Đức');
    await press(button('Tạo tài khoản'));
    await list(ALL.slice(0, 4));
  };
  const box = () => $<HTMLInputElement>('app-temp-password input');
  const leaked = (secret = SECRET) => document.documentElement.outerHTML.includes(secret) || $$<HTMLInputElement>('input').some((i) => i.value.includes(secret));
  const page = () => harness.routeDebugElement!.componentInstance as object;
  /** Mọi signal và LiveData mà trang đang giữ. */
  const memory = (of = page()) => {
    return JSON.stringify((Object.values(of) as unknown[]).map((v) => (typeof v === 'function' && 'set' in v ? (v as unknown as () => unknown)() : v instanceof LiveData ? v.data() : null)));
  };
  const toasts = () => TestBed.inject(ToastService).toasts().map((t) => t.message);
  const kept = () => TestBed.inject(ToastService).toasts().map((t) => t.duration);
  return { harness, ctrl, rap, $, $$, settle, one, after, reply, list, goto, boot, beat, rows, row, cells, acts, top, title, button, press, type, pick, invite, box, leaked, page, memory, toasts, kept };
}

describe('StaffPage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date('2026-12-12T12:12:00Z'));
    setOnLine(true);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    vi.useRealTimers();
    setOnLine(true);
  });

  it('đủ chữ, đủ dòng như bản thiết kế', async () => {
    const { boot, $, $$, cells, button } = await setup();
    await boot();
    expect([text($('h1')), text($('.ad-sub')), !!button('Mời nhân viên')]).toEqual([
      'Nhân viên', 'Mỗi người một tài khoản. Vai trò quyết định menu họ thấy; cụm rạp quyết định dữ liệu họ được xem.', true,
    ]);
    expect(text($('caption'))).toBe('Danh sách nhân viên');
    expect($$('th').map(text)).toEqual(['Nhân viên', 'Vai trò', 'Cụm rạp', 'Trạng thái', 'Hoạt động', 'Thao tác']);
    expect(['Lâm Hà', 'Trần Quốc Việt', 'Ngọc Anh', 'Trương Hải', 'Lê Duyên'].map((n) => cells(n).slice(0, 5))).toEqual([
      ['LHLâm Hàha.lam@example.com', 'Chủ rạp', 'Mọi cụm', 'Đang hoạt động', '19:10 hôm nay'],
      ['QVTrần Quốc Việtviet.tran@example.com', 'Quản lý cụm', 'Mây Xanh Quận 1', 'Đang hoạt động', '18:40 hôm nay'],
      ['NANgọc Anhngocanh@example.com', 'Thu ngân', 'Mây Xanh Quận 1', 'Đang hoạt động', '18:40 hôm nay'],
      ['THTrương Hảihai.truong@example.com', 'Soát vé', 'Mây Xanh Quận 1', 'Đang hoạt động', '17:05 11/12'],
      ['LDLê Duyênduyen.le@example.com', 'Soát vé', 'Mây Xanh Thủ Đức', 'Đã mời', 'Mật khẩu tạm còn 31 giờ'],
    ]);
    expect($$('.ad-grid4 .ad-card').map(text)).toEqual([
      'Chủ rạpMọi màn, mọi cụm, cài đặt và nhân viên.',
      'Quản lý cụmLịch chiếu, phòng, giá, đơn hàng của cụm được giao.',
      'Thu ngânChỉ Bán tại quầy và đơn của mình.',
      'Soát véChỉ màn Soát vé trên điện thoại.',
    ]);
  });

  it('chủ rạp (kể cả chính mình) không có nút nào; đang khóa thì chỉ Sửa; chờ đổi mật khẩu thì có thêm cấp lại', async () => {
    const { boot, acts, row } = await setup();
    const second = member({ id: 'u9', name: 'Chủ Hai', roles: ['TENANT_OWNER'], cinemaIds: [] });
    await boot([OWNER, second, ANH, { ...DUYEN, name: 'Khóa Rồi', id: 's8', active: false }, DUYEN]);
    expect(['Lâm Hà', 'Chủ Hai', 'Ngọc Anh', 'Khóa Rồi', 'Lê Duyên'].map(acts)).toEqual([[], [], ['Sửa'], ['Sửa'], ['Cấp lại mật khẩu tạm', 'Sửa']]);
    expect([...row('Lê Duyên').querySelectorAll('button')].map((b) => b.getAttribute('aria-label'))).toEqual(['Cấp lại mật khẩu tạm cho Lê Duyên', 'Sửa Lê Duyên']);
  });

  it('nhiều vai trò thì đủ nhãn', async () => {
    const { boot, row } = await setup();
    await boot([OWNER, member({ roles: ['CASHIER', 'TICKET_CHECKER'] })]);
    expect([...row('Ngọc Anh').querySelectorAll('td:nth-child(2) .cb-badge')].map(text)).toEqual(['Thu ngân', 'Soát vé']);
  });

  describe('mời', () => {
    it('tạo xong: hiện mật khẩu tạm một lần, dòng mới có ngay; đóng là hết trong trang và trong bộ nhớ', async () => {
      const { boot, invite, one, after, box, title, leaked, memory, cells, reply, beat, press, button, $$, toasts } = await setup();
      await boot(ALL.slice(0, 4));
      await invite();
      await after((r) => r.flush(issued(DUYEN)), one(STAFF_URL, 'POST'));
      expect([title(), box()?.value, $$('.cb-dialog').length]).toEqual(['Mật khẩu tạm của Lê Duyên', SECRET, 1]);
      expect(cells('Lê Duyên')[3]).toBe('Đã mời');
      await reply();
      // lượt tự hỏi lại không đụng tới hộp
      await beat();
      await reply();
      expect([box()?.value, title()]).toEqual([SECRET, 'Mật khẩu tạm của Lê Duyên']);
      expect(memory()).toContain(SECRET);
      await press(button('Đóng'));
      expect([box(), leaked(), memory().includes(SECRET)]).toEqual([null, false, false]);
      expect(JSON.stringify([toasts(), { ...localStorage }, { ...sessionStorage }, location.href])).not.toContain(SECRET);
      expect(document.activeElement).toBe(button('Mời nhân viên'));
    });

    it('đóng hộp khi danh sách chưa kịp tải lại: bản dòng mới đang giữ cũng không có mật khẩu', async () => {
      const { boot, invite, one, after, memory, press, button, cells } = await setup();
      await boot(ALL.slice(0, 4));
      await invite();
      await after((r) => r.flush(issued(DUYEN)), one(STAFF_URL, 'POST'));
      await press(button('Đóng'));
      expect([cells('Lê Duyên')[3], memory().includes(DUYEN.email), memory().includes(SECRET)]).toEqual(['Đã mời', true, false]);
    });

    it('rời trang lúc đang chờ cấp lại: bỏ mật khẩu, dặn cấp lại', async () => {
      const { boot, row, press, button, one, after, harness, settle, leaked, toasts, kept, page, memory } = await setup();
      await boot();
      await press(button('Cấp lại mật khẩu tạm', row('Lê Duyên')));
      const [r, left] = [one(REISSUE, 'POST'), page()];
      await harness.navigateByUrl('/khac');
      await settle();
      await after((x) => x.flush(issued(DUYEN)), r);
      expect([leaked(), memory(left).includes(SECRET), toasts()]).toEqual([
        false, false, ['Đã cấp mật khẩu tạm cho Lê Duyên nhưng chưa ai thấy mật khẩu tạm. Bạn mở Nhân viên rồi cấp lại nhé.'],
      ]);
      // không tự ẩn
      expect(kept()).toEqual([0]);
    });

    it('rời trang lúc đang tạo, đang cấp, đang khóa: kết quả về sau vẫn được báo', async () => {
      const said = async (start: 'tạo' | 'cấp' | 'khóa', act: (r: TestRequest) => void) => {
        const t = await setup();
        await t.boot(start === 'tạo' ? ALL.slice(0, 4) : ALL);
        let r: TestRequest;
        if (start === 'tạo') {
          await t.invite();
          r = t.one(STAFF_URL, 'POST');
        } else if (start === 'cấp') {
          await t.press(t.button('Cấp lại mật khẩu tạm', t.row('Lê Duyên')));
          r = t.one(REISSUE, 'POST');
        } else {
          await t.press(t.button('Sửa', t.row('Lê Duyên')));
          await t.press(t.button('Khóa tài khoản'));
          await t.press(t.button('Khóa tài khoản'));
          r = t.one(`${STAFF_URL}/s6`, 'PATCH');
        }
        await t.harness.navigateByUrl('/khac');
        await t.settle();
        await t.after(act, r);
        // lượt đối chiếu sau khi mất phản hồi
        t.ctrl.match(STAFF_URL).forEach((x) => !x.cancelled && lose(x));
        await t.settle();
        const out = t.toasts();
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        localStorage.clear();
        return out;
      };
      const done = (m: StaffMember) => (r: TestRequest) => r.flush(issued(m));
      expect(await said('tạo', done(DUYEN))).toEqual(['Đã tạo tài khoản Lê Duyên nhưng chưa ai thấy mật khẩu tạm. Bạn mở Nhân viên rồi cấp lại nhé.']);
      expect(await said('tạo', lose)).toEqual(['Chưa rõ đã tạo tài khoản Lê Duyên chưa. Bạn mở Nhân viên để xem lại nhé.']);
      expect(await said('tạo', refuse(403))).toEqual(['Chưa tạo tài khoản Lê Duyên được. Tài khoản của bạn không có quyền làm việc này.']);
      expect(await said('cấp', lose)).toEqual(['Chưa rõ đã cấp mật khẩu tạm cho Lê Duyên chưa. Bạn mở Nhân viên để xem lại nhé.']);
      expect(await said('khóa', lose)).toEqual(['Chưa rõ đã khóa tài khoản Lê Duyên chưa. Bạn mở Nhân viên để xem lại nhé.']);
      expect(await said('khóa', (r) => r.flush({ ...DUYEN, active: false }))).toEqual([]);
      expect(await said('cấp', refuse(401))).toEqual([]);
    });

    it('đăng xuất lúc đang tạo, đang cấp: người sau không thấy tên nhân viên của người trước', async () => {
      for (const start of ['tạo', 'cấp']) {
        const { boot, invite, press, button, row, one, after, harness, ctrl, settle, toasts } = await setup();
        await boot(start === 'tạo' ? ALL.slice(0, 4) : ALL);
        if (start === 'tạo') await invite();
        else await press(button('Cấp lại mật khẩu tạm', row('Lê Duyên')));
        const r = one(start === 'tạo' ? STAFF_URL : REISSUE, 'POST');
        void TestBed.inject(SessionStore).logout();
        ctrl.match(`${AUTH}/logout`).forEach((x) => x.flush(null));
        await harness.navigateByUrl('/khac');
        await settle();
        await after((x) => x.flush(issued(DUYEN)), r);
        expect([start, toasts()]).toEqual([start, []]);
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        localStorage.clear();
      }
    });

    it('rời trang lúc hộp đang mở: không còn mật khẩu', async () => {
      const { boot, invite, one, after, leaked, harness, settle, page, memory } = await setup();
      await boot(ALL.slice(0, 4));
      await invite();
      await after((r) => r.flush(issued(DUYEN)), one(STAFF_URL, 'POST'));
      const left = page();
      expect([leaked(), memory(left).includes(SECRET)]).toEqual([true, true]);
      await harness.navigateByUrl('/khac');
      await settle();
      expect([leaked(), memory(left).includes(SECRET)]).toEqual([false, false]);
    });

    it('tạo mất phản hồi mà đã có: mời cấp lại mật khẩu tạm', async () => {
      const { boot, invite, one, after, list, top, title, button, press, box, cells, $$ } = await setup();
      await boot(ALL.slice(0, 4));
      await invite();
      await after(lose, one(STAFF_URL, 'POST'));
      await list(ALL);
      expect([$$('.cb-dialog').length, title(), text(top()!.querySelector('.cb-dialog__desc'))]).toEqual([
        1, 'Đã tạo tài khoản Lê Duyên', 'Mất phản hồi lúc tạo nên chưa ai thấy mật khẩu tạm. Bạn cấp lại để lấy mật khẩu mới nhé.',
      ]);
      expect(text(document.body)).not.toMatch(/đã tồn tại|đã có trong danh sách/);
      expect(cells('Lê Duyên')[3]).toBe('Đã mời');
      expect(document.activeElement).toBe(button('Cấp lại mật khẩu tạm'));
      await press(button('Cấp lại mật khẩu tạm'));
      await after((r) => r.flush(issued(DUYEN)), one(REISSUE, 'POST'));
      expect([title(), box()?.value, $$('.cb-dialog').length]).toEqual(['Mật khẩu tạm của Lê Duyên', SECRET, 1]);
    });

    it('tạo chưa rõ, đóng hộp, mời lại đúng email đó: mời cấp lại mật khẩu tạm', async () => {
      const { boot, invite, one, after, press, button, reply, list, title, top, box, type, pick } = await setup();
      await boot(ALL.slice(0, 4));
      await invite();
      await after(lose, one(STAFF_URL, 'POST'));
      await after(lose, one(STAFF_URL));
      await press(button('Hủy'));
      await reply(ALL);
      await press(button('Mời nhân viên'));
      await type('Họ tên', 'Lê Duyên');
      await type('Email', DUYEN.email);
      await pick('Thu ngân');
      await pick('Mây Xanh Quận 1');
      await press(button('Tạo tài khoản'));
      await list(ALL);
      expect([title(), text(top()!.querySelector('.cb-dialog__desc'))]).toEqual([
        'Lê Duyên đã có tài khoản',
        'Email này đã được mời nhưng chưa đăng nhập lần nào. Chưa ai có mật khẩu tạm thì bạn cấp lại để lấy mật khẩu mới nhé. Vai trò và cụm giữ như lần mời trước.',
      ]);
      await press(button('Cấp lại mật khẩu tạm'));
      await after((r) => r.flush(issued(DUYEN)), one(REISSUE, 'POST'));
      expect(box()?.value).toBe(SECRET);
    });

    it('để sau cũng được: dòng mới vẫn có nút cấp lại', async () => {
      const { boot, invite, one, after, list, button, press, top, acts } = await setup();
      await boot(ALL.slice(0, 4));
      await invite();
      await after(lose, one(STAFF_URL, 'POST'));
      await list(ALL);
      await press(button('Để sau'));
      expect([top(), acts('Lê Duyên')]).toEqual([undefined, ['Cấp lại mật khẩu tạm', 'Sửa']]);
      expect(document.activeElement).not.toBe(document.body);
    });
  });

  describe('cấp lại mật khẩu tạm', () => {
    it('từ danh sách: một lời gọi dù bấm hai lần, hiện mật khẩu mới, hạn mới; đóng thì về đúng nút', async () => {
      const { boot, row, press, one, after, ctrl, box, title, cells, button, reply } = await setup();
      await boot([OWNER, { ...DUYEN, tempPasswordExpiresAt: '2026-12-12T12:00:00Z' }]);
      expect(cells('Lê Duyên')[4]).toBe('Mật khẩu tạm đã hết hạn');
      const act = button('Cấp lại mật khẩu tạm', row('Lê Duyên'))!;
      await press(act);
      expect([act.disabled, act.getAttribute('aria-busy')]).toEqual([true, 'true']);
      act.click();
      const r = one(REISSUE, 'POST');
      expect(ctrl.match(REISSUE)).toEqual([]);
      const fresh = { ...DUYEN, tempPasswordExpiresAt: '2026-12-14T12:12:00Z' };
      await after((x) => x.flush(issued(fresh, OTHER)), r);
      expect([title(), box()?.value, cells('Lê Duyên')[4]]).toEqual(['Mật khẩu tạm của Lê Duyên', OTHER, 'Mật khẩu tạm còn 48 giờ']);
      await reply([OWNER, fresh]);
      await press(button('Đóng'));
      expect(document.activeElement).toBe(button('Cấp lại mật khẩu tạm', row('Lê Duyên')));
    });

    it('đang cấp cho người này thì chưa mời được người khác, để mật khẩu sau không đè mật khẩu trước', async () => {
      const { boot, row, press, button, one, after, $ } = await setup();
      await boot();
      const add = () => $<HTMLButtonElement>('[data-invite]')!.disabled;
      expect(add()).toBe(false);
      await press(button('Cấp lại mật khẩu tạm', row('Lê Duyên')));
      expect(add()).toBe(true);
      await after((r) => r.flush(issued(DUYEN)), one(REISSUE, 'POST'));
      expect(add()).toBe(false);
    });

    it('mất phản hồi: nói mật khẩu cũ có thể đã hết dùng, cho cấp lại', async () => {
      const { boot, row, press, one, after, title, top, button, box, reply, $$ } = await setup();
      await boot();
      await press(button('Cấp lại mật khẩu tạm', row('Lê Duyên')));
      await after(lose, one(REISSUE, 'POST'));
      const desc = () => text(top()!.querySelector('.cb-dialog__desc'));
      expect([title(), desc()]).toEqual([
        'Chưa nhận được mật khẩu tạm của Lê Duyên', 'Mất kết nối mạng, chưa rõ đã cấp chưa. Mật khẩu cũ có thể đã hết dùng, bạn cấp lại để lấy mật khẩu mới nhé.',
      ]);
      await reply();
      await press(button('Cấp lại mật khẩu tạm'));
      await after(refuse(503), one(REISSUE, 'POST'));
      expect([desc().startsWith('Máy chủ đang lỗi, chưa rõ đã cấp chưa.'), document.activeElement === button('Cấp lại mật khẩu tạm')]).toEqual([true, true]);
      await reply();
      await press(button('Cấp lại mật khẩu tạm'));
      await after((r) => r.flush(issued(DUYEN, OTHER)), one(REISSUE, 'POST'));
      expect([box()?.value, $$('.cb-dialog').length]).toEqual([OTHER, 1]);
    });

    it.each([
      [409, 'STAFF_LOCKED', 'Tài khoản đang khóa. Mở khóa trước rồi cấp mật khẩu nhé.', 'Tài khoản đang khóa. Mở khóa trước rồi cấp mật khẩu nhé.'],
      [404, 'NOT_FOUND', 'Không tìm thấy', 'Không tìm thấy nhân viên này nữa.'],
      [403, 'FORBIDDEN', 'Không có quyền', 'Tài khoản của bạn không có quyền làm việc này.'],
    ])('server từ chối %s %s: báo và tải lại danh sách', async (status, code, message, shown) => {
      const { boot, row, press, one, after, button, toasts, top, reply, acts } = await setup();
      await boot();
      await press(button('Cấp lại mật khẩu tạm', row('Lê Duyên')));
      await after(refuse(status, code, message), one(REISSUE, 'POST'));
      expect([toasts(), top()]).toEqual([[shown], undefined]);
      await reply([OWNER, { ...DUYEN, active: false }]);
      expect(acts('Lê Duyên')).toEqual(['Sửa']);
    });

    it('từ hộp sửa của người đang hoạt động', async () => {
      const { boot, row, press, one, after, button, box, cells, reply } = await setup();
      await boot();
      await press(button('Sửa', row('Ngọc Anh')));
      await press(button('Cấp lại mật khẩu tạm'));
      await press(button('Cấp lại mật khẩu tạm'));
      expect(button('Sửa', row('Ngọc Anh'))!.getAttribute('aria-busy')).toBe('true');
      const after48 = { ...ANH, mustChangePassword: true, tempPasswordExpiresAt: '2026-12-14T12:12:00Z' };
      await after((r) => r.flush(issued(after48, OTHER)), one(`${STAFF_URL}/s1/temp-password`, 'POST'));
      expect([box()?.value, cells('Ngọc Anh')[3], cells('Ngọc Anh')[4]]).toEqual([OTHER, 'Chờ đổi mật khẩu', 'Mật khẩu tạm còn 48 giờ']);
      await reply([OWNER, after48]);
      await press(button('Đóng'));
      expect(row('Ngọc Anh').contains(document.activeElement)).toBe(true);
    });
  });

  describe('sửa, khóa', () => {
    it('khóa rồi mở khóa: dòng đổi ngay, có báo, về nút Sửa', async () => {
      const { boot, row, press, button, one, after, cells, toasts, reply, top } = await setup();
      await boot();
      await press(button('Sửa', row('Ngọc Anh')));
      await press(button('Khóa tài khoản'));
      await press(button('Khóa tài khoản'));
      const locked = { ...ANH, active: false };
      await after((r) => r.flush(locked), one(`${STAFF_URL}/s1`, 'PATCH'));
      expect([cells('Ngọc Anh')[3], toasts(), top()]).toEqual(['Đã khóa', ['Đã khóa tài khoản của Ngọc Anh'], undefined]);
      expect(document.activeElement).toBe(button('Sửa', row('Ngọc Anh')));
      await reply([OWNER, locked]);
      await press(button('Sửa', row('Ngọc Anh')));
      await press(button('Mở khóa'));
      await after((r) => r.flush(ANH), one(`${STAFF_URL}/s1`, 'PATCH'));
      expect([cells('Ngọc Anh')[3], toasts().at(-1)]).toEqual(['Đang hoạt động', 'Đã mở khóa tài khoản của Ngọc Anh']);
    });

    it('lưu xong mà tải lại lỗi: vẫn hiện bản vừa lưu; lượt tải sau thì theo server', async () => {
      const { boot, row, press, button, type, one, after, cells, toasts, beat, reply, ctrl } = await setup();
      await boot();
      await press(button('Sửa', row('Ngọc Anh')));
      await type('Họ tên', 'Ngọc Ánh');
      await press(button('Lưu thay đổi'));
      await after((r) => r.flush({ ...ANH, name: 'Ngọc Ánh' }), one(`${STAFF_URL}/s1`, 'PATCH'));
      expect(toasts()).toEqual(['Đã lưu Ngọc Ánh']);
      ctrl.match(CINEMAS_URL);
      await after(lose, one(STAFF_URL));
      expect(cells('Ngọc Ánh')[1]).toBe('Thu ngân');
      await beat();
      await reply([OWNER, { ...ANH, name: 'Người khác sửa' }]);
      expect(cells('Người khác sửa')[1]).toBe('Thu ngân');
    });

    it('lượt hỏi đang chạy từ trước khi lưu về muộn: không kéo dòng về bản cũ', async () => {
      const { boot, row, press, button, one, after, cells, beat, reply } = await setup();
      await boot();
      await press(button('Sửa', row('Ngọc Anh')));
      await beat();
      const late = one(STAFF_URL);
      await press(button('Khóa tài khoản'));
      await press(button('Khóa tài khoản'));
      await after((r) => r.flush({ ...ANH, active: false }), one(`${STAFF_URL}/s1`, 'PATCH'));
      await after((r) => r.flush(ALL), late);
      expect(cells('Ngọc Anh')[3]).toBe('Đã khóa');
      await reply([OWNER, { ...ANH, active: false }]);
      expect(cells('Ngọc Anh')[3]).toBe('Đã khóa');
    });

    it('đang điền mà danh sách tự làm mới: hộp giữ nguyên; đóng lại thì về nút Sửa dù dòng đã đổi', async () => {
      const { boot, row, press, button, type, beat, reply, $, cells } = await setup();
      await boot();
      await press(button('Sửa', row('Ngọc Anh')));
      await type('Họ tên', 'Đang gõ dở');
      await beat();
      const other = { ...ANH, name: 'Bản mới', mustChangePassword: true, tempPasswordExpiresAt: '2026-12-14T12:12:00Z' };
      await reply([OWNER, other]);
      expect([$<HTMLInputElement>('.cb-dialog input')!.value, cells('Bản mới')[3]]).toEqual(['Đang gõ dở', 'Chờ đổi mật khẩu']);
      await press(button('Hủy'));
      expect(document.activeElement).toBe(button('Sửa', row('Bản mới')));
    });

    it('người đang sửa bị xóa khỏi danh sách: đóng hộp thì focus về nút mời', async () => {
      const { boot, row, press, button, beat, reply } = await setup();
      await boot();
      await press(button('Sửa', row('Ngọc Anh')));
      await beat();
      await reply([OWNER]);
      await press(button('Hủy'));
      expect(document.activeElement).toBe(button('Mời nhân viên'));
    });
  });

  describe('thời gian', () => {
    it('mật khẩu tạm hết hạn lúc trang đang mở: tự đổi chữ, không cần tải lại', async () => {
      const { boot, cells, beat } = await setup();
      await boot([OWNER, { ...DUYEN, tempPasswordExpiresAt: '2026-12-12T12:12:20Z' }]);
      expect(cells('Lê Duyên').slice(3, 5)).toEqual(['Đã mời', 'Mật khẩu tạm còn 1 giờ']);
      await beat(30_000);
      expect(cells('Lê Duyên').slice(3, 5)).toEqual(['Đã mời', 'Mật khẩu tạm đã hết hạn']);
    });

    it('qua nửa đêm giờ Việt Nam: "hôm nay" thành ngày', async () => {
      vi.setSystemTime(new Date('2026-12-12T16:59:45Z'));
      const { boot, cells, beat } = await setup();
      await boot();
      expect(cells('Ngọc Anh')[4]).toBe('18:40 hôm nay');
      await beat(30_000);
      expect(cells('Ngọc Anh')[4]).toBe('18:40 12/12');
    });

    it('máy chạy sai giờ: tính theo giờ server', async () => {
      const { boot, cells } = await setup();
      // máy đang ở 19:12 ngày 12/12, server đã sang 14/12
      TestBed.inject(ServerClock).observe('Mon, 14 Dec 2026 02:00:00 GMT');
      await boot();
      expect([cells('Ngọc Anh')[4], cells('Lê Duyên')[4]]).toEqual(['18:40 12/12', 'Mật khẩu tạm đã hết hạn']);
    });
  });

  describe('tải dữ liệu', () => {
    it('đang tải, lỗi thì có nút thử lại', async () => {
      const { goto, $, ctrl, one, after, press, button, reply, rows } = await setup();
      await goto();
      expect($('[aria-busy="true"]')).not.toBeNull();
      ctrl.match(CINEMAS_URL);
      await after(refuse(500), one(STAFF_URL));
      expect(text($('.cb-state'))).toContain('Máy chủ không phản hồi khi tải danh sách nhân viên (mã lỗi 500)');
      await press(button('Thử lại'));
      await reply();
      expect(rows()).toHaveLength(5);
    });

    it('vừa mất quyền chủ rạp: không để lại danh sách, hộp đang mở vẫn còn', async () => {
      const { boot, beat, one, after, rows, $, press, button, title } = await setup();
      await boot();
      await press(button('Mời nhân viên'));
      await beat();
      await after(refuse(403, 'FORBIDDEN', 'Không có quyền'), one(STAFF_URL));
      expect([rows().length, text($('.cb-state')).includes('chưa được cấp quyền'), title()]).toEqual([0, true, 'Mời nhân viên']);
    });

    it('mất mạng: giữ danh sách cũ, khóa nút', async () => {
      const { boot, one, after, $, $$, settle, rows, reply, button } = await setup();
      await boot();
      setOnLine(false);
      await settle();
      await after(lose, one(STAFF_URL));
      expect([text($('app-stale-banner')).includes('Mất kết nối mạng.'), rows().length]).toEqual([true, 5]);
      expect([button('Mời nhân viên')!.disabled, $$<HTMLButtonElement>('tbody button').every((b) => b.disabled)]).toEqual([true, true]);
      setOnLine(true);
      await settle();
      await reply();
      expect([$('app-stale-banner'), button('Mời nhân viên')!.disabled]).toEqual([null, false]);
    });
  });
});

describe('quyền vào /nhan-vien', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => document.documentElement.removeAttribute('style'));

  async function open(roles: StaffRole[], allowed: boolean) {
    localStorage.setItem(KEY, 'R1');
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        provideHttpClient(withInterceptors([staffAuthInterceptor])),
        provideHttpClientTesting(),
        { provide: AUTH_SESSION, useExisting: SessionStore },
      ],
    });
    const harness = await RouterTestingHarness.create();
    const ctrl = TestBed.inject(HttpTestingController);
    const nav = harness.navigateByUrl('/nhan-vien');
    await flushStart(ctrl, roles);
    if (allowed) await flushRap(ctrl);
    await nav;
    return { ctrl, router: TestBed.inject(Router), text: text(harness.fixture.nativeElement) };
  }

  it.each<StaffRole>(['CINEMA_MANAGER', 'CASHIER', 'TICKET_CHECKER'])('%s: không có quyền, không hỏi danh sách', async (role) => {
    const s = await open([role], false);
    expect(s.text).toContain('Bạn không có quyền xem trang này');
    expect(s.ctrl.match(STAFF_URL)).toEqual([]);
  });

  it('chủ rạp vào được', async () => {
    const s = await open(['TENANT_OWNER'], true);
    expect([s.router.url, s.ctrl.match(STAFF_URL).length]).toEqual(['/nhan-vien', 1]);
  });
});
