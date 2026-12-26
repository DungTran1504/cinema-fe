import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminCinemaView, AUTH_SESSION, PriceBoard, staffAuthInterceptor, StaffRole } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { routes } from '../../app.routes';
import { RapStore } from '../../core/rap.store';
import { AUTH, CINEMAS_URL, flushRap, flushStart, KEY, TENANT, TENANT_URL, tokens } from '../../core/session.fixture';
import { SessionStore } from '../../core/session.store';
import { AdminShell } from '../../shell/admin-shell';
import { NO_REFUNDS } from '../orders/orders.fixture';
import { Q1, TD } from '../rooms/rooms.fixture';
import { unsavedGuard } from '../../shared/unsaved-changes';
import { board, CORE, DIFFERENT, TD_BOARD } from './prices.fixture';
import { PricesPage } from './prices.page';

const boardUrl = (id = 'c1') => `${CORE}/${id}/price-board`;
const pricesUrl = (id = 'c1') => `${CORE}/${id}/prices`;
const EVERY = 60_000;
const RANGE = 'Giá từ 1.000 ₫ đến 10.000.000 ₫';
const [NORMAL, VIP, COUPLE] = ['Giá ghế thường (đồng)', 'Giá ghế VIP (đồng)', 'Giá ghế đôi (đồng)'];
const HALF = 'Rời trang này thì mất các thay đổi vừa làm.';

@Component({ template: '' })
class Blank {}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const lose = (r: TestRequest) => r.error(new ProgressEvent('error'));
const refuse = (status: number, code = 'X', message = 'x', details = {}) => (r: TestRequest) => r.flush({ code, message, details }, { status, statusText: 'x' });
const setOnLine = (v: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};
const priced = (NORMAL: number, VIP: number, COUPLE = 180_000) => board({ prices: { NORMAL, VIP, COUPLE } });

/** Trang nằm trong khung thật, để thấy ô chọn cụm trên thanh trên và hộp hỏi khi rời trang. */
async function setup(cinemas: AdminCinemaView[] = [Q1, TD], roles: StaffRole[] = ['TENANT_OWNER']) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: '', component: AdminShell, children: [{ path: 'bang-gia', component: PricesPage, canDeactivate: [unsavedGuard] }, { path: '**', component: Blank }] },
      ]),
      provideHttpClient(),
      provideHttpClientTesting(),
      NO_REFUNDS,
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const rap = TestBed.inject(RapStore);
  const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles }));
  await login;
  const load = rap.load();
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush(cinemas);
  await load;

  const root = harness.fixture.nativeElement as HTMLElement;
  document.body.appendChild(root);
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  /** Không dùng whenStable(): đang hỏi lúc rời trang thì lần chuyển trang còn treo. */
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r));
      harness.detectChanges();
    }
  };
  const one = (url: string, method = 'GET') => {
    const list = ctrl.match((r) => r.method === method && r.url === url);
    expect(list.map((r) => `${r.request.method} ${r.request.url}`)).toEqual([`${method} ${url}`]);
    return list[0];
  };
  /** Các lời gọi đang chờ, trừ lượt đã bỏ. */
  const calls = () => ctrl.match(() => true).filter((r) => !r.cancelled).map((r) => `${r.request.method} ${r.request.url}`);
  const after = async (act: (r: TestRequest) => void, r: TestRequest) => {
    act(r);
    await settle();
  };
  const reply = (b: PriceBoard = board(), id = 'c1') => after((r) => r.flush(b), one(boardUrl(id)));
  /** Trả lời lời gọi lưu đang chờ; `now` là bảng giá server trả về. */
  const saved = (now: PriceBoard, id = 'c1') => after((r) => r.flush(now.prices), one(pricesUrl(id), 'PUT'));
  const goto = async () => {
    await harness.navigateByUrl('/bang-gia');
    await settle();
  };
  const boot = async (b?: PriceBoard) => {
    await goto();
    await reply(b);
  };
  const beat = async () => {
    vi.advanceTimersByTime(EVERY);
    await settle();
  };
  const button = (label: string) => $$<HTMLButtonElement>('button').find((b) => text(b) === label);
  const press = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled]).toEqual([label, false]);
    b!.focus();
    b!.click();
    await settle();
  };
  const box = (label: string) => $<HTMLInputElement>(`input[aria-label="${label}"]`)!;
  const values = () => [NORMAL, VIP, COUPLE].map((l) => box(l).value);
  /** Gõ như người dùng: ô đang có focus, rời ô khi `leave`. */
  const type = async (label: string, value: string, leave = true) => {
    const el = box(label);
    el.focus();
    el.value = value;
    el.setSelectionRange(value.length, value.length);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    if (leave) el.blur();
    await settle();
  };
  const error = (label: string) => {
    const el = box(label);
    const hint = el.getAttribute('aria-describedby');
    return el.getAttribute('aria-invalid') === 'true' ? text(hint ? document.getElementById(hint) : null) : '';
  };
  const count = () => text($('.bg-foot [aria-live]'));
  const locked = () => [button('Hoàn tác')!.disabled, button('Lưu bảng giá')!.disabled];
  const alert = () => text($('form [role="alert"]'));
  const tab = async (name: string) => {
    $$<HTMLButtonElement>('[role="tab"]').find((t) => text(t) === name)!.click();
    await settle();
  };
  const top = () => $<HTMLSelectElement>('.ad-top select');
  const viewing = () => [text($('[role="tab"][aria-selected="true"]')), text(top()?.selectedOptions[0]), text($('#pr-h')).replace('Giá mặc định · ', '')];
  const shows = () => $$('.bg-shows > li').map(text);
  const toasts = () => TestBed.inject(ToastService).toasts().map((t) => [t.tone, t.message]);
  const asking = () => [text($('.cb-dialog__title')), text($('.cb-dialog__desc'))];
  return { harness, ctrl, router, rap, $, $$, settle, one, calls, after, reply, saved, goto, boot, beat, button, press, box, values, type, error, count, locked, alert, tab, top, viewing, shows, toasts, asking };
}

describe('PricesPage', () => {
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

  describe('xem bảng giá', () => {
    it('đủ chữ, ô giá, dòng sửa lần cuối như bản thiết kế', async () => {
      const { goto, reply, $, $$, values, count, locked, viewing, box } = await setup();
      await goto();
      expect([$('[aria-busy="true"]') !== null, $('.bg-foot')]).toEqual([true, null]);
      await reply();
      expect([text($('h1')), text($('.ad-sub'))]).toEqual([
        'Bảng giá',
        'Giá mặc định theo loại ghế cho từng cụm rạp. Khi tạo suất chiếu, giá được chép sang suất và sửa riêng được.',
      ]);
      expect(viewing()).toEqual(['Mây Xanh Quận 1', 'Mây Xanh Quận 1', 'Mây Xanh Quận 1']);
      expect(text($('.ad-cardhead .ad-cap'))).toBe('Sửa lần cuối 01/12/2026 bởi Lâm Hà');
      expect($$('.bg-list > li').map((li) => [text(li.querySelector('b')), text(li.querySelector('.ad-cap')), text(li.querySelector('.cb-field__affix'))])).toEqual([
        ['Ghế thường', 'Ô chuẩn, phần lớn phòng chiếu', '₫'],
        ['Ghế VIP', 'Thường ở các hàng giữa, có biểu tượng ngôi sao', '₫'],
        ['Ghế đôi', 'Một ô rộng gấp đôi, bán như một đơn vị cho 2 người', '₫'],
      ]);
      expect([values(), box(NORMAL).inputMode, count(), locked()]).toEqual([['75.000', '95.000', '180.000'], 'numeric', 'Không có thay đổi', [true, true]]);
      expect(text($('.ad-banner--info'))).toBe('Giá mới chỉ dùng cho suất tạo sau khi lưu. Suất đã tạo giữ nguyên giá của suất đó.');
    });

    it('suất có giá khác: giờ Việt Nam, — cho loại phòng không có, bấm là tới lịch đúng ngày', async () => {
      const { boot, $, $$, shows } = await setup();
      await boot(board({ different: DIFFERENT, differentTotal: 3 }));
      expect([text($('#pr-own')), text($('.bg-own .cb-badge'))]).toEqual(['Suất có giá khác bảng giá', '3 suất']);
      expect(shows()).toEqual([
        'T7 12/12 · 21:45 · Phòng 3Hành Tinh Cuối Cùng · 2D65.000 / 85.000 / 160.000Thường / VIP / Đôi',
        'CN 13/12 · 00:30 · Phòng 3Hành Tinh Cuối Cùng · 2D · Nháp60.000 / 80.000 / 150.000Thường / VIP / Đôi',
        'CN 13/12 · 10:00 · Phòng 5Hành Tinh Cuối Cùng · 3D95.000 / 115.000 / —Thường / VIP / Đôi',
      ]);
      // suất 00:30 nằm ở lịch của ngày dương lịch đó
      expect($$('.bg-shows a').map((a) => a.getAttribute('href'))).toEqual(['/lich-chieu?ngay=2026-12-12', '/lich-chieu?ngay=2026-12-13', '/lich-chieu?ngay=2026-12-13']);
    });

    it('nhiều hơn 20 suất: dòng cuối nói còn bao nhiêu; không có suất nào', async () => {
      const { boot, beat, reply, shows, $ } = await setup();
      await boot(board({ different: Array.from({ length: 20 }, (_, i) => ({ ...DIFFERENT[0], id: `x${i}` })), differentTotal: 34 }));
      expect([text($('.bg-own .cb-badge')), shows().length, shows().at(-1), $('.bg-shows > li:last-child a')]).toEqual(['34 suất', 21, 'và 14 suất nữa', null]);
      await beat();
      await reply();
      expect([text($('.bg-none')), shows(), $('.bg-own .cb-badge')]).toEqual(['Mọi suất sắp chiếu đang theo bảng giá này.', [], null]);
    });

    it('cụm chưa có giá: ô trống có gợi ý, không báo lỗi; đặt trước một loại được', async () => {
      const { boot, values, box, error, type, count, press, one, after, reply, $ } = await setup();
      const none = board({ prices: { NORMAL: 0, VIP: 0, COUPLE: 0 }, updatedAt: null, updatedBy: null });
      await boot(none);
      expect([values(), box(VIP).placeholder, $('.ad-cardhead .ad-cap')]).toEqual([['', '', ''], 'Chưa đặt giá', null]);
      await type(COUPLE, '5');
      await type(COUPLE, '');
      expect([count(), error(COUPLE)]).toEqual(['Không có thay đổi', '']);
      await type(VIP, '95000');
      await press('Lưu bảng giá');
      const put = one(pricesUrl(), 'PUT');
      expect([put.request.body, [NORMAL, COUPLE].map(error)]).toEqual([{ VIP: 95_000 }, ['', '']]);
      await after((r) => r.flush({ NORMAL: 0, VIP: 95_000, COUPLE: 0 }), put);
      await reply(board({ prices: { NORMAL: 0, VIP: 95_000, COUPLE: 0 } }));
      expect([values(), count()]).toEqual([['', '95.000', ''], 'Không có thay đổi']);
    });

    it('người sửa không còn tên thì chỉ ghi ngày', async () => {
      const { boot, $ } = await setup();
      // 01:00 ngày 02/12 giờ VN
      await boot(board({ updatedAt: '2026-12-01T18:00:00Z', updatedBy: null }));
      expect(text($('.ad-cardhead .ad-cap'))).toBe('Sửa lần cuối 02/12/2026');
    });

    it('rạp một cụm thì không có tab', async () => {
      const { boot, $, top } = await setup([Q1], ['CINEMA_MANAGER']);
      await boot();
      expect([$('[role="tablist"]'), top(), text($('#pr-h'))]).toEqual([null, null, 'Giá mặc định · Mây Xanh Quận 1']);
    });

    it('rạp chưa có cụm: chủ rạp có lối thêm cụm, quản lý thì không', async () => {
      const a = await setup([]);
      await a.goto();
      expect([text(a.$('.cb-state__title')), text(a.$('.cb-state a')), a.$('.cb-state a')?.getAttribute('href')]).toEqual(['Rạp chưa có cụm nào', 'Thêm cụm rạp', '/cum-rap']);
      expect([a.$('.cb-skel'), a.calls()]).toEqual([null, []]);
      TestBed.resetTestingModule();
      const b = await setup([], ['CINEMA_MANAGER']);
      await b.goto();
      expect([text(b.$('.cb-state__title')), b.$('.cb-state a')]).toEqual(['Rạp chưa có cụm nào', null]);
    });

    it('server lỗi lúc mở trang thì Thử lại được; mất quyền ở cụm', async () => {
      const { goto, after, one, press, reply, values, beat, $ } = await setup();
      await goto();
      await after(refuse(503, 'HTTP_503'), one(boardUrl()));
      expect(text($('.cb-state__desc'))).toBe('Máy chủ không phản hồi khi tải bảng giá (mã lỗi 503). Dữ liệu của bạn không bị ảnh hưởng.');
      await press('Thử lại');
      await reply();
      expect(values()).toEqual(['75.000', '95.000', '180.000']);
      await beat();
      await after(refuse(403, 'FORBIDDEN'), one(boardUrl()));
      expect([text($('.cb-state__title')), $('.bg-foot')]).toEqual(['Bạn không có quyền xem trang này', null]);
    });
  });

  describe('sửa giá', () => {
    it('đổi một loại: đếm một thay đổi, PUT chỉ có loại đó, xong thì tải lại và báo', async () => {
      const { boot, type, count, locked, press, one, after, reply, toasts, values, $, shows, calls } = await setup();
      await boot();
      await type(VIP, '100000');
      expect([values(), count(), locked()]).toEqual([['75.000', '100.000', '180.000'], 'Có 1 thay đổi chưa lưu', [false, false]]);
      await press('Lưu bảng giá');
      const put = one(pricesUrl(), 'PUT');
      expect(put.request.body).toEqual({ VIP: 100_000 });
      const now = board({ ...priced(75_000, 100_000), updatedAt: '2026-12-12T12:12:00Z', updatedBy: 'Trần Quốc Việt', different: DIFFERENT, differentTotal: 3 });
      await after((r) => r.flush(now.prices), put);
      expect(toasts()).toEqual([['success', 'Đã lưu bảng giá Mây Xanh Quận 1']]);
      // chờ bản mới thì ô vẫn là giá vừa gõ, không nháy về giá cũ
      expect(values()[1]).toBe('100.000');
      await reply(now);
      expect([values(), count(), locked(), text($('.ad-cardhead .ad-cap')), shows().length, calls()]).toEqual([
        ['75.000', '100.000', '180.000'], 'Không có thay đổi', [true, true], 'Sửa lần cuối 12/12/2026 bởi Trần Quốc Việt', 3, [],
      ]);
    });

    it('Hoàn tác trả mọi ô về giá server', async () => {
      const { boot, type, count, press, values, locked, calls } = await setup();
      await boot();
      await type(NORMAL, '80000');
      await type(COUPLE, '');
      expect(count()).toBe('Có 2 thay đổi chưa lưu');
      await press('Hoàn tác');
      expect([values(), count(), locked(), calls()]).toEqual([['75.000', '95.000', '180.000'], 'Không có thay đổi', [true, true], []]);
      // nút vừa bấm đã khóa thì focus về ô đầu
      expect(document.activeElement?.getAttribute('aria-label')).toBe(NORMAL);
    });

    it.each(['999', '10.000.001', '0', '', '999999999999'])('%j: báo lỗi ở đúng ô, không gửi', async (value) => {
      const { boot, type, error, press, calls } = await setup();
      await boot();
      await type(NORMAL, '80000');
      await type(VIP, value, false);
      // đang gõ dở thì chưa nhắc
      expect(error(VIP)).toBe('');
      await press('Lưu bảng giá');
      expect([[NORMAL, VIP, COUPLE].map(error), calls()]).toEqual([['', RANGE, ''], []]);
      expect(document.activeElement?.getAttribute('aria-label')).toBe(VIP);
      await type(VIP, '1000', false);
      expect(error(VIP)).toBe('');
    });

    it('rời ô là nhắc ngay, chưa cần bấm lưu', async () => {
      const { boot, type, error } = await setup();
      await boot();
      await type(VIP, '999');
      expect(error(VIP)).toBe(RANGE);
    });

    it.each([['85.000 ₫', '85.000'], ['85,000', '85.000'], [' 85000đ', '85.000'], ['chưa rõ', '']])('dán %j ra %j', async (value, want) => {
      const { boot, type, box } = await setup();
      await boot();
      await type(VIP, value, false);
      expect(box(VIP).value).toBe(want);
    });

    it('gõ vào giữa số: con trỏ ở lại đúng chỗ', async () => {
      const { boot, box, settle } = await setup();
      await boot();
      const el = box(COUPLE);
      el.focus();
      // 180.000 gõ thêm 5 sau số 1 ⇒ 1.580.000
      el.value = '1580.000';
      el.setSelectionRange(2, 2);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
      expect([el.value, el.selectionStart, document.activeElement === el]).toEqual(['1.580.000', 3, true]);
    });

    it('sửa về đúng giá đang có thì hết là thay đổi', async () => {
      const { boot, type, count, locked } = await setup();
      await boot();
      await type(VIP, '9500');
      expect(count()).toBe('Có 1 thay đổi chưa lưu');
      await type(VIP, '95000');
      expect([count(), locked()]).toEqual(['Không có thay đổi', [true, true]]);
    });

    it('phím Enter trong ô cũng là lưu', async () => {
      const { boot, type, $, one, settle } = await setup();
      await boot();
      await type(VIP, '100000', false);
      $('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      await settle();
      expect(one(pricesUrl(), 'PUT').request.body).toEqual({ VIP: 100_000 });
    });

    it('bấm đúp chỉ gửi một lần; đang lưu thì khóa ô; xong thì focus không rơi', async () => {
      const { boot, type, button, box, settle, calls, after, reply, one } = await setup();
      await boot();
      await type(VIP, '100000');
      const save = button('Lưu bảng giá')!;
      save.focus();
      save.click();
      save.click();
      await settle();
      const put = one(pricesUrl(), 'PUT');
      expect([box(NORMAL).readOnly, button('Hoàn tác')!.disabled, save.getAttribute('aria-busy'), calls()]).toEqual([true, true, 'true', []]);
      await after((r) => r.flush(priced(75_000, 100_000).prices), put);
      await reply(priced(75_000, 100_000));
      expect([box(NORMAL).readOnly, document.activeElement?.getAttribute('aria-label')]).toEqual([false, NORMAL]);
    });
  });

  describe('người khác cũng sửa', () => {
    it('đang gõ mà dữ liệu mới về thì không mất chữ', async () => {
      const { boot, type, box, beat, reply, values, count, $ } = await setup();
      await boot();
      await type(VIP, '100', false);
      const el = box(VIP);
      await beat();
      await reply(board({ ...priced(80_000, 90_000), updatedBy: 'Trần Quốc Việt' }));
      // ô không sửa thì theo giá mới
      expect([values(), box(VIP) === el, document.activeElement === el]).toEqual([['80.000', '100', '180.000'], true, true]);
      expect([count(), text($('.ad-cardhead .ad-cap'))]).toEqual(['Có 1 thay đổi chưa lưu', 'Sửa lần cuối 01/12/2026 bởi Trần Quốc Việt']);
    });

    it('số thay đổi tính theo giá mới của server, và người khác đã đặt đúng giá đó thì thôi giữ', async () => {
      const { boot, type, beat, reply, values, count, press, one } = await setup();
      await boot();
      await type(NORMAL, '80000');
      await type(VIP, '100000');
      await beat();
      await reply(priced(80_000, 90_000));
      expect([values(), count()]).toEqual([['80.000', '100.000', '180.000'], 'Có 1 thay đổi chưa lưu']);
      // giá thường giờ là của server, không phải bản sửa của mình
      await beat();
      await reply(priced(85_000, 90_000));
      expect([values(), count()]).toEqual([['85.000', '100.000', '180.000'], 'Có 1 thay đổi chưa lưu']);
      await type(VIP, '90000');
      expect(count()).toBe('Không có thay đổi');
      await type(VIP, '95000');
      await press('Lưu bảng giá');
      expect(one(pricesUrl(), 'PUT').request.body).toEqual({ VIP: 95_000 });
    });

    it('lượt tự hỏi lại đang chạy lúc lưu đem về giá cũ: không nháy về giá cũ', async () => {
      const { boot, type, beat, press, one, saved, reply, values, count, after } = await setup();
      await boot();
      await type(VIP, '100000');
      await beat();
      const old = one(boardUrl());
      await press('Lưu bảng giá');
      await saved(priced(75_000, 100_000));
      await after((r) => r.flush(board()), old);
      expect(values()[1]).toBe('100.000');
      await reply(priced(75_000, 100_000));
      expect([values()[1], count()]).toEqual(['100.000', 'Không có thay đổi']);
    });

    it('vừa lưu xong người khác đổi tiếp: theo giá của họ, không coi là mình chưa lưu', async () => {
      const { boot, type, press, saved, reply, values, count } = await setup();
      await boot();
      await type(VIP, '100000');
      await press('Lưu bảng giá');
      await saved(priced(75_000, 100_000));
      await reply(priced(75_000, 105_000));
      expect([values()[1], count()]).toEqual(['105.000', 'Không có thay đổi']);
    });
  });

  describe('nhiều cụm', () => {
    it('đổi cụm khi đang sửa thì bản sửa của cụm cũ còn nguyên', async () => {
      const { boot, type, tab, reply, values, count, viewing, press, one, top, settle } = await setup();
      await boot();
      await type(VIP, '100000');
      await tab('Mây Xanh Thủ Đức');
      await reply(TD_BOARD, 'c2');
      expect([viewing(), values(), count()]).toEqual([Array(3).fill('Mây Xanh Thủ Đức'), ['70.000', '90.000', '170.000'], 'Không có thay đổi']);
      await type(NORMAL, '71000');
      // quay lại bằng ô chọn ở thanh trên
      top()!.value = 'c1';
      top()!.dispatchEvent(new Event('change'));
      await settle();
      await reply();
      expect([viewing(), values(), count()]).toEqual([Array(3).fill('Mây Xanh Quận 1'), ['75.000', '100.000', '180.000'], 'Có 1 thay đổi chưa lưu']);
      await press('Lưu bảng giá');
      expect(one(pricesUrl(), 'PUT').request.body).toEqual({ VIP: 100_000 });
      await tab('Mây Xanh Thủ Đức');
      await reply(TD_BOARD, 'c2');
      expect([values()[0], count()]).toEqual(['71.000', 'Có 1 thay đổi chưa lưu']);
    });

    it('tab đi được bằng phím mũi tên', async () => {
      const { boot, $, settle, viewing, reply } = await setup();
      await boot();
      expect($('[role="tablist"]')!.getAttribute('aria-label')).toBe('Cụm rạp');
      const on = $('[role="tab"][aria-selected="true"]')!;
      on.focus();
      on.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
      await settle();
      expect([text(document.activeElement), document.activeElement?.getAttribute('tabindex')]).toEqual(['Mây Xanh Thủ Đức', '0']);
      await reply(TD_BOARD, 'c2');
      expect(viewing()[2]).toBe('Mây Xanh Thủ Đức');
    });

    it('đổi cụm lúc đang lưu: cụm kia vẫn sửa được, kết quả ghi đúng tên cụm đã gửi', async () => {
      const { boot, type, press, tab, reply, one, after, values, count, box, toasts, calls } = await setup();
      await boot();
      await type(VIP, '100000');
      await press('Lưu bảng giá');
      const put = one(pricesUrl(), 'PUT');
      await tab('Mây Xanh Thủ Đức');
      await reply(TD_BOARD, 'c2');
      expect(box(VIP).readOnly).toBe(false);
      await type(VIP, '91000');
      await after((r) => r.flush(priced(75_000, 100_000).prices), put);
      expect([toasts(), calls()]).toEqual([[['success', 'Đã lưu bảng giá Mây Xanh Quận 1']], []]);
      expect([values(), count()]).toEqual([['70.000', '91.000', '170.000'], 'Có 1 thay đổi chưa lưu']);
      await tab('Mây Xanh Quận 1');
      await reply(priced(75_000, 100_000));
      expect([values()[1], count()]).toEqual(['100.000', 'Không có thay đổi']);
    });

    it('đổi cụm lúc đang lưu mà lưu lỗi: báo kèm tên cụm, dải lỗi chỉ ở cụm đã gửi', async () => {
      const { boot, type, press, tab, reply, one, after, alert, toasts, count, values } = await setup();
      await boot();
      await type(VIP, '100000');
      await press('Lưu bảng giá');
      const put = one(pricesUrl(), 'PUT');
      await tab('Mây Xanh Thủ Đức');
      await reply(TD_BOARD, 'c2');
      await after(lose, put);
      // đang xem cụm khác nên hỏi thẳng giá của cụm đã gửi
      await after((r) => r.flush(board().prices), one(pricesUrl()));
      const said = 'Mất kết nối mạng nên chưa lưu được. Bạn bấm lưu lại nhé.';
      expect([alert(), toasts()]).toEqual(['', [['danger', `Bảng giá Mây Xanh Quận 1: ${said}`]]]);
      await tab('Mây Xanh Quận 1');
      await reply();
      expect([alert(), values()[1], count()]).toEqual([said, '100.000', 'Có 1 thay đổi chưa lưu']);
    });
  });

  it('đổi cụm rồi quay lại lúc đang lưu: lượt đọc trước khi lưu xong không đè giá vừa lưu', async () => {
    const { boot, type, press, tab, one, saved, after, reply, values, count, toasts } = await setup();
    await boot();
    await type(VIP, '100000');
    await press('Lưu bảng giá');
    await tab('Mây Xanh Thủ Đức');
    one(boardUrl('c2'));
    await tab('Mây Xanh Quận 1');
    const old = one(boardUrl());
    await saved(priced(75_000, 100_000));
    await after((r) => r.flush(board()), old);
    await reply(priced(75_000, 100_000));
    expect([values()[1], count(), toasts().length]).toEqual(['100.000', 'Không có thay đổi', 1]);
  });

  describe('lưu không trọn vẹn', () => {
    async function losing(act: (r: TestRequest) => void = lose) {
      const t = await setup();
      await t.boot();
      await t.type(NORMAL, '80000');
      await t.type(VIP, '100000');
      await t.press('Lưu bảng giá');
      await t.after(act, t.one(pricesUrl(), 'PUT'));
      return t;
    }

    it.each([['mất mạng', lose], ['502', refuse(502, 'HTTP_502')]])('%s mà server đã ghi: coi là đã lưu', async (_, act) => {
      const { reply, toasts, alert, count, calls } = await losing(act);
      await reply(priced(80_000, 100_000));
      expect([toasts(), alert(), count(), calls()]).toEqual([[['success', 'Đã lưu bảng giá Mây Xanh Quận 1']], '', 'Không có thay đổi', []]);
    });

    it.each([['mất mạng', lose, 'Mất kết nối mạng'], ['502', refuse(502, 'HTTP_502'), 'Máy chủ đang lỗi']])('%s mà server chưa ghi: giữ bản sửa, lưu lại được', async (_, act, why) => {
      const { reply, toasts, alert, count, values, press, one } = await losing(act);
      await reply();
      expect([toasts(), alert()]).toEqual([[], `${why} nên chưa lưu được. Bạn bấm lưu lại nhé.`]);
      expect([values(), count()]).toEqual([['80.000', '100.000', '180.000'], 'Có 2 thay đổi chưa lưu']);
      await press('Lưu bảng giá');
      expect([one(pricesUrl(), 'PUT').request.body, alert()]).toEqual([{ NORMAL: 80_000, VIP: 100_000 }, '']);
    });

    it('server ghi muộn, sau lúc đối chiếu: lượt hỏi kế thấy đã đúng thì thôi báo lỗi', async () => {
      const { reply, beat, alert, count } = await losing();
      await reply();
      expect(alert()).toBe('Mất kết nối mạng nên chưa lưu được. Bạn bấm lưu lại nhé.');
      await beat();
      await reply(priced(80_000, 100_000));
      expect([alert(), count()]).toEqual(['', 'Không có thay đổi']);
    });

    it('server chê giá lúc đang xem cụm khác: báo tên cụm, quay lại thấy lỗi ở đúng ô', async () => {
      const { boot, type, press, one, tab, reply, after, toasts, error } = await setup();
      await boot();
      await type(VIP, '100000');
      await press('Lưu bảng giá');
      const put = one(pricesUrl(), 'PUT');
      await tab('Mây Xanh Thủ Đức');
      await reply(TD_BOARD, 'c2');
      await after(refuse(400, 'VALIDATION_FAILED', 'Giá không hợp lệ', { fields: { VIP: 'tối đa 90.000 ₫' } }), put);
      expect([toasts(), error(VIP)]).toEqual([[['danger', 'Bảng giá Mây Xanh Quận 1: Giá không hợp lệ']], '']);
      await tab('Mây Xanh Quận 1');
      await reply();
      expect(error(VIP)).toBe('Giá tối đa 90.000 ₫');
    });

    it('chỉ một loại đúng giá đã gửi: nói rõ loại nào chưa', async () => {
      const { reply, toasts, alert, count, values } = await losing();
      await reply(priced(80_000, 90_000));
      expect([toasts(), alert()]).toEqual([[], 'Mất kết nối mạng. Ghế thường đã có giá mới; Ghế VIP thì chưa, giá trên hệ thống là 90.000 ₫. Bạn xem rồi bấm lưu lại nhé.']);
      expect([values(), count()]).toEqual([['80.000', '100.000', '180.000'], 'Có 1 thay đổi chưa lưu']);
    });

    it('tải lại cũng lỗi: chưa rõ, không nói là đã lưu hay chưa', async () => {
      const { after, one, alert, count, toasts, button } = await losing();
      await after(lose, one(boardUrl()));
      expect([alert(), count(), toasts()]).toEqual(['Mất kết nối mạng, chưa rõ đã lưu chưa. Có mạng lại thì bạn bấm lưu lần nữa nhé.', 'Có 2 thay đổi chưa lưu', []]);
      expect(document.activeElement).toBe(button('Lưu bảng giá'));
    });

    it('lưu được mà tải lại lỗi: vẫn là đã lưu, ô theo giá server trả về', async () => {
      const { boot, type, press, saved, after, one, toasts, values, count, alert } = await setup();
      await boot();
      await type(VIP, '100000');
      await press('Lưu bảng giá');
      await saved(priced(75_000, 100_000));
      await after(refuse(503, 'HTTP_503'), one(boardUrl()));
      expect([toasts().length, values()[1], count(), alert()]).toEqual([1, '100.000', 'Không có thay đổi', '']);
    });

    it('server chê giá một loại: lỗi nằm ở đúng ô, sửa ô đó thì gửi lại được', async () => {
      const t = await losing(refuse(400, 'VALIDATION_FAILED', 'Giá không hợp lệ', { fields: { VIP: 'tối đa 10.000.000 ₫' } }));
      expect([[NORMAL, VIP, COUPLE].map(t.error), t.alert(), t.toasts()]).toEqual([['', 'Giá tối đa 10.000.000 ₫', ''], '', []]);
      expect(document.activeElement?.getAttribute('aria-label')).toBe(VIP);
      await t.type(VIP, '90000');
      expect(t.error(VIP)).toBe('');
      t.ctrl.match(boardUrl()).forEach((r) => r.flush(board()));
      await t.press('Lưu bảng giá');
      expect(t.one(pricesUrl(), 'PUT').request.body).toEqual({ NORMAL: 80_000, VIP: 90_000 });
    });

    it('server từ chối vì lý do khác: báo câu của server', async () => {
      const { alert, count } = await losing(refuse(403, 'FORBIDDEN', 'Bạn không có quyền ở cụm này'));
      expect([alert(), count()]).toEqual(['Bạn không có quyền ở cụm này', 'Có 2 thay đổi chưa lưu']);
    });

    it('hết phiên: đã có hộp thoại riêng, chỉ giữ bản sửa', async () => {
      const { alert, count, toasts, locked, calls } = await losing(refuse(401, 'SESSION_EXPIRED'));
      expect([alert(), count(), toasts(), locked(), calls()]).toEqual(['', 'Có 2 thay đổi chưa lưu', [], [false, false], []]);
    });

    it('mất mạng: khóa lưu, vẫn gõ tiếp được; có mạng thì mở lại', async () => {
      const { boot, type, settle, after, one, locked, values, $, reply, press, count } = await setup();
      await boot();
      await type(VIP, '100000');
      setOnLine(false);
      await settle();
      await after(lose, one(boardUrl()));
      expect([text($('app-stale-banner')).includes('Mất kết nối mạng.'), locked()]).toEqual([true, [false, true]]);
      await type(NORMAL, '80000');
      $('form')!.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      await settle();
      expect([values()[0], count()]).toEqual(['80.000', 'Có 2 thay đổi chưa lưu']);
      setOnLine(true);
      await settle();
      await reply();
      expect([$('app-stale-banner'), locked()]).toEqual([null, [false, false]]);
      await press('Lưu bảng giá');
      one(pricesUrl(), 'PUT');
    });
  });

  describe('rời trang', () => {
    async function leaving(t: Awaited<ReturnType<typeof setup>>) {
      void t.router.navigateByUrl('/phim');
      await t.settle();
    }

    it('còn thay đổi thì hỏi, không thì đi luôn', async () => {
      const t = await setup();
      await t.boot();
      await t.type(VIP, '100000');
      await leaving(t);
      expect(t.asking()).toEqual(['Bạn có thay đổi chưa lưu', HALF]);
      await t.press('Ở lại');
      expect([t.values()[1], t.router.url]).toEqual(['100.000', '/bang-gia']);
      await t.press('Hoàn tác');
      await leaving(t);
      expect([t.asking()[0], t.router.url]).toEqual(['', '/phim']);
    });

    it('chỗ chưa lưu ở cụm khác: nói rõ cụm nào', async () => {
      const t = await setup();
      await t.boot();
      await t.type(VIP, '100000');
      await t.tab('Mây Xanh Thủ Đức');
      await t.reply(TD_BOARD, 'c2');
      expect(t.count()).toBe('Không có thay đổi');
      await leaving(t);
      expect(t.asking()).toEqual(['Bạn có thay đổi chưa lưu', `Bảng giá Mây Xanh Quận 1 chưa lưu. ${HALF}`]);
      await t.press('Ở lại');
      await t.type(VIP, '91000');
      await leaving(t);
      expect(t.asking()[1]).toBe(`Bảng giá Mây Xanh Quận 1, Mây Xanh Thủ Đức chưa lưu. ${HALF}`);
      await t.press('Rời trang');
      expect(t.router.url).toBe('/phim');
    });

    it('lưu xong là rời được ngay, không chờ tải lại', async () => {
      const t = await setup();
      await t.boot();
      await t.type(VIP, '100000');
      await t.press('Lưu bảng giá');
      await t.saved(priced(75_000, 100_000));
      expect(t.calls()).toEqual([`GET ${boardUrl()}`]);
      await leaving(t);
      expect([t.asking()[0], t.router.url]).toEqual(['', '/phim']);
    });

    it('rời trang lúc đang lưu: vẫn biết kết quả', async () => {
      const t = await setup();
      await t.boot();
      await t.type(VIP, '100000');
      await t.press('Lưu bảng giá');
      const put = t.one(pricesUrl(), 'PUT');
      await leaving(t);
      await t.press('Rời trang');
      await t.after(lose, put);
      await t.after((r) => r.flush(priced(75_000, 100_000).prices), t.one(pricesUrl()));
      expect(t.toasts()).toEqual([['success', 'Đã lưu bảng giá Mây Xanh Quận 1']]);
    });

    it('rời trang lúc đang lưu mà không rõ, hoặc bị từ chối: câu báo ở lại, không bảo bấm lưu ở trang đã đóng', async () => {
      const said = async (put: (r: TestRequest) => void, read?: (r: TestRequest) => void) => {
        const t = await setup();
        await t.boot();
        await t.type(VIP, '100000');
        await t.press('Lưu bảng giá');
        const sent = t.one(pricesUrl(), 'PUT');
        await leaving(t);
        await t.press('Rời trang');
        await t.after(put, sent);
        if (read) await t.after(read, t.one(pricesUrl()));
        const out = TestBed.inject(ToastService).toasts().map((x) => [x.message, x.duration]);
        TestBed.resetTestingModule();
        document.body.replaceChildren();
        localStorage.clear();
        return out;
      };
      const LOOK = 'Bạn mở lại Bảng giá để xem nhé.';
      expect(await said(lose, lose)).toEqual([[`Bảng giá Mây Xanh Quận 1: Mất kết nối mạng, chưa rõ đã lưu chưa. ${LOOK}`, 0]]);
      expect(await said(lose, (r) => r.flush(board().prices))).toEqual([[`Bảng giá Mây Xanh Quận 1: Mất kết nối mạng nên chưa lưu được. ${LOOK}`, 0]]);
      expect(await said(refuse(403, 'X', 'Không có quyền'))).toEqual([[`Bảng giá Mây Xanh Quận 1: Không có quyền. ${LOOK}`, 0]]);
    });

    it('đăng xuất lúc đang lưu, người khác vào: không báo và không giữ giá của người trước', async () => {
      const t = await setup();
      await t.boot();
      await t.type(VIP, '100000');
      await t.press('Lưu bảng giá');
      const put = t.one(pricesUrl(), 'PUT');
      const session = TestBed.inject(SessionStore);
      void session.logout();
      t.ctrl.match(`${AUTH}/logout`).forEach((r) => r.flush(null));
      const login = session.login('b@b.c', 'mat-khau', true);
      t.ctrl.expectOne(`${AUTH}/login`).flush(tokens(5, { id: 'u2', roles: ['TENANT_OWNER'] }));
      await login;
      await t.after((r) => r.flush(priced(75_000, 100_000).prices), put);
      expect([t.toasts(), t.calls().filter((c) => c.includes('prices'))]).toEqual([[], []]);
    });
  });
});

describe('quyền vào /bang-gia', () => {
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
    const nav = harness.navigateByUrl('/bang-gia');
    await flushStart(ctrl, roles);
    if (allowed) await flushRap(ctrl);
    await nav;
    return { ctrl, router: TestBed.inject(Router), text: text(harness.fixture.nativeElement) };
  }

  it.each<StaffRole>(['CASHIER', 'TICKET_CHECKER'])('%s: không có quyền, không hỏi bảng giá', async (role) => {
    const s = await open([role], false);
    expect(s.text).toContain('Bạn không có quyền xem trang này');
    expect(s.ctrl.match(boardUrl())).toEqual([]);
  });

  it.each<StaffRole>(['TENANT_OWNER', 'CINEMA_MANAGER'])('%s vào được', async (role) => {
    const s = await open([role], true);
    expect([s.router.url, s.ctrl.match(boardUrl()).length]).toEqual(['/bang-gia', 1]);
  });

  it('có bản sửa thì route thật cũng hỏi; các màn có link tới đây cùng quyền với màn này', () => {
    const [mine, ...from] = ['bang-gia', 'lich-chieu', 'tong-quan'].map((path) => routes.flatMap((r) => r.children ?? []).find((r) => r.path === path)!);
    expect(mine.canDeactivate).toEqual([unsavedGuard]);
    for (const r of from) expect(r.data!['roles']).toEqual(mine.data!['roles']);
  });
});
