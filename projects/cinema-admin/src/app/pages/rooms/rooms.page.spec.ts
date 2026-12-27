import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AdminCinemaView, RoomLayout, RoomSeat, RoomView, StaffRole } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, tokens } from '@cinema/staff/testing';
import { CINEMAS_URL, TENANT, TENANT_URL } from '../../core/rap.fixture';
import { RapStore } from '../../core/rap.store';
import { AdminShell } from '../../shell/admin-shell';
import { LAYOUTS } from '../editor/editor.fixture';
import { NO_REFUNDS } from '../orders/orders.fixture';
import { Q1, roomOf, ROOMS, TD } from './rooms.fixture';
import { RoomsPage } from './rooms.page';

const roomsUrl = (id: string) => `${CINEMAS_URL}/${id}/rooms`;
const EVERY = 60_000;
const NEW: AdminCinemaView = { id: 'c9', name: 'Thử 6b', address: null, openingHours: null, roomCount: 0 };

@Component({ template: '' })
class Blank {}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim();
const down = (r: TestRequest, status = 503) => r.flush({ code: `HTTP_${status}`, message: 'x', details: {} }, { status, statusText: 'x' });
const lost = (r: TestRequest) => r.error(new ProgressEvent('error'));
const setOnLine = (v: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};

/** Trang nằm trong khung thật, để thấy ô chọn cụm trên thanh trên. */
async function setup(cinemas: AdminCinemaView[] = [Q1, TD], roles: StaffRole[] = ['TENANT_OWNER']) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '', component: AdminShell, children: [{ path: 'cum-rap', component: RoomsPage }, { path: '**', component: Blank }] }]),
      provideHttpClient(),
      provideHttpClientTesting(),
      NO_REFUNDS,
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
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
  const list = (all: AdminCinemaView[]) => after((r) => r.flush(all), one(CINEMAS_URL));
  /** Trả lời một lượt tải của trang: phòng của cụm đang xem và danh sách cụm. */
  const reply = async (rooms: RoomView[] = ROOMS, id = 'c1', all = cinemas) => {
    one(roomsUrl(id)).flush(rooms);
    await list(all);
  };
  const goto = async () => {
    await harness.navigateByUrl('/cum-rap');
    await settle();
  };
  const boot = async (rooms?: RoomView[]) => {
    await goto();
    await reply(rooms);
  };
  const beat = async () => {
    vi.advanceTimersByTime(EVERY);
    await settle();
  };
  const named = (label: string) => $$('button, a').filter((b) => text(b) === label);
  const click = async (label: string) => {
    const b = named(label)[0] as HTMLButtonElement;
    expect([label, b?.disabled ?? false]).toEqual([label, false]);
    b.focus();
    b.click();
    await settle();
  };
  const hrefs = (label: string) => named(label).map((a) => a.getAttribute('href'));
  const picks = () => $$('nav[aria-label="Cụm rạp"] button');
  const pick = async (name: string) => {
    picks().find((b) => text(b.querySelector('b')) === name)!.click();
    await settle();
  };
  const pressed = () => picks().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => text(b.querySelector('b')));
  const top = () => $<HTMLSelectElement>('.ad-top select');
  const chosen = () => text(top()?.selectedOptions[0]);
  const cards = () => $$('article');
  const type = async (label: string, value: string) => {
    const el = $$('.cb-field').find((f) => text(f.querySelector('label')).replace('*', '') === label)!.querySelector('input')!;
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  return { harness, ctrl, rap, $, $$, settle, one, after, list, reply, goto, boot, beat, named, click, hrefs, picks, pick, pressed, top, chosen, cards, type };
}

describe('RoomsPage', () => {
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

  it('đủ chữ, thẻ cụm, thẻ phòng như bản thiết kế', async () => {
    const { boot, $, picks, pressed, cards, named, hrefs } = await setup();
    await boot();
    expect([text($('h1')), text($('.ad-sub'))]).toEqual(['Cụm rạp & Phòng chiếu', 'Chọn một cụm để xem phòng, rồi mở trình vẽ để sửa sơ đồ ghế.']);
    expect(picks().map(text)).toEqual([
      'Mây Xanh Quận 1Tầng 5, 88 đường Mây Xanh, Quận 1, TP Hồ Chí Minh08:00 – 24:003 phòng',
      'Mây Xanh Thủ ĐứcTầng 3, 12 đường Sao Mai, TP Thủ Đức, TP Hồ Chí Minh09:00 – 23:301 phòng',
    ]);
    expect(pressed()).toEqual(['Mây Xanh Quận 1']);
    const section = $('section[aria-labelledby="rooms-h"]')!;
    expect(text($('#rooms-h'))).toBe('Mây Xanh Quận 1');
    expect(text(section.querySelector('.ad-cap'))).toBe('Tầng 5, 88 đường Mây Xanh, Quận 1, TP Hồ Chí Minh · mở cửa 08:00 – 24:00');
    expect([named('Thêm cụm rạp').length, named('Sửa thông tin cụm').length, hrefs('Thêm phòng')]).toEqual([1, 1, ['/cum-rap/c1/phong-moi']]);
    expect(cards().map((c) => [text(c.querySelector('b')), text(c.querySelector('.cb-badge')), text(c.querySelector('.ad-cap'))])).toEqual([
      ['Phòng 1', '9 suất đang bán', '90 ghế · 84 thường · 6 đôi'],
      ['Phòng 3', '14 suất đang bán', '207 ghế · 158 thường · 40 VIP · 9 đôi · 2 hỏng'],
      ['Phòng 5', 'Chưa mở bán suất nào', '372 ghế · 312 thường · 48 VIP · 12 đôi'],
    ]);
    expect(cards().map((c) => c.querySelector('.cb-badge')!.className)).toEqual(['cb-badge cb-badge--success', 'cb-badge cb-badge--success', 'cb-badge cb-badge--info']);
    expect(hrefs('Mở trình vẽ')).toEqual(['/cum-rap/phong/r1', '/cum-rap/phong/r3', '/cum-rap/phong/r5']);
    expect(named('Mở trình vẽ').map((a) => a.getAttribute('aria-label'))).toEqual(['Mở trình vẽ Phòng 1', 'Mở trình vẽ Phòng 3', 'Mở trình vẽ Phòng 5']);
    expect(text($('app-rooms-page'))).not.toMatch(/2D|3D|null|undefined/);
  });

  it('cụm thiếu địa chỉ, giờ mở cửa thì không để lại dấu chấm hay chữ thừa', async () => {
    const { goto, reply, picks, $, $$ } = await setup([{ ...Q1, address: null, openingHours: null }]);
    await goto();
    await reply();
    expect(picks().map(text)).toEqual(['Mây Xanh Quận 13 phòng']);
    expect(text($$('section[aria-labelledby="rooms-h"] .ad-card')[0])).toBe('Mây Xanh Quận 1Sửa thông tin cụmThêm phòng');
    expect($('nav[aria-label="Cụm rạp"] svg')).not.toBeNull();
  });

  describe('sơ đồ nhỏ', () => {
    const seat = (row: number, col: number, p: Partial<RoomSeat> = {}): RoomSeat => ({ row, col, span: 1, type: 'NORMAL', label: `${row}-${col}`, broken: false, ...p });
    const draw = async (layout: RoomLayout) => {
      const t = await setup();
      await t.boot([roomOf('Phòng 9', layout)]);
      return t.$('app-room-mini')!;
    };

    it('loại ghế, ghế đôi, ghế hỏng, lối đi, hàng trống đúng ô', async () => {
      const mini = await draw({
        rows: 4, cols: 6, rowLabels: ['A', 'B', 'C', 'D'],
        seats: [seat(0, 0), seat(0, 2, { type: 'VIP' }), seat(2, 0, { type: 'COUPLE', span: 2 }), seat(2, 4, { type: 'VIP', broken: true }), seat(2, 5, { broken: true })],
      });
      expect(mini.getAttribute('aria-hidden')).toBe('true');
      expect(mini.querySelector('.ad-mini__screen')).not.toBeNull();
      const grid = mini.querySelector<HTMLElement>('.ad-mini')!;
      // hàng B, D không có ghế vẫn chiếm chỗ
      expect([grid.style.gridTemplateColumns, grid.style.gridTemplateRows]).toEqual(['repeat(6, minmax(0, 1fr))', 'repeat(4, 6px)']);
      expect([...grid.querySelectorAll('i')].map((i) => [i.style.gridRow, i.style.gridColumn, i.className])).toEqual([
        ['1', '1 / span 1', ''],
        ['1', '3 / span 1', 'is-vip'],
        ['3', '1 / span 2', 'is-couple'],
        ['3', '5 / span 1', 'is-blocked'],
        ['3', '6 / span 1', 'is-blocked'],
      ]);
    });

    it('phòng 26 × 40: đủ 1040 ô; hỏi lại thì giữ nguyên phần tử', async () => {
      const seats = Array.from({ length: 1040 }, (_, i) => seat(Math.floor(i / 40), i % 40));
      const big = roomOf('Phòng 9', { rows: 26, cols: 40, rowLabels: [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'], seats });
      const { boot, beat, reply, $$ } = await setup();
      await boot([big]);
      const cells = $$('app-room-mini i');
      expect(cells).toHaveLength(1040);
      await beat();
      await reply([structuredClone(big)]);
      expect($$('app-room-mini i').every((c, i) => c === cells[i])).toBe(true);
    });

    it('phòng chưa có ghế', async () => {
      const mini = await draw({ rows: 3, cols: 5, rowLabels: ['A', 'B', 'C'], seats: [] });
      expect(mini.querySelectorAll('i')).toHaveLength(0);
      expect(text(mini.closest('article')!.querySelector('.ad-cap'))).toBe('0 ghế');
    });
  });

  it('cụm chưa có phòng', async () => {
    const { boot, $, cards, hrefs, named } = await setup();
    await boot([]);
    expect(text($('.cb-state__title'))).toBe('Cụm này chưa có phòng chiếu');
    expect(hrefs('Thêm phòng')).toEqual(['/cum-rap/c1/phong-moi', '/cum-rap/c1/phong-moi']);
    expect(named('Thêm phòng').map((a) => !!a.closest('.cb-state'))).toEqual([false, true]);
    expect(cards()).toEqual([]);
  });

  it('đổi cụm ở cột trái thì thanh trên đổi theo; phản hồi của cụm cũ về muộn không đè', async () => {
    const { goto, one, reply, pick, pressed, chosen, cards, settle, $, hrefs } = await setup();
    await goto();
    const [late] = [one(roomsUrl('c1'))];
    one(CINEMAS_URL);
    await pick('Mây Xanh Thủ Đức');
    expect([pressed(), chosen(), localStorage.getItem('cb-admin-cinema')]).toEqual([['Mây Xanh Thủ Đức'], 'Mây Xanh Thủ Đức', 'c2']);
    expect([text($('#rooms-h')), hrefs('Thêm phòng')]).toEqual(['Mây Xanh Thủ Đức', ['/cum-rap/c2/phong-moi']]);
    expect([cards().length, $('[aria-busy="true"]') !== null]).toEqual([0, true]);
    if (!late.cancelled) late.flush(ROOMS);
    await settle();
    expect(cards()).toHaveLength(0);
    await reply([roomOf('Phòng Lớn', LAYOUTS.p1, { cinemaId: 'c2' })], 'c2');
    expect(cards().map((c) => text(c.querySelector('b')))).toEqual(['Phòng Lớn']);
  });

  it('đổi cụm ở thanh trên thì cột trái đổi theo, bỏ phòng của cụm cũ', async () => {
    const { boot, top, settle, pressed, cards, reply } = await setup();
    await boot();
    top()!.value = 'c2';
    top()!.dispatchEvent(new Event('change'));
    await settle();
    expect([pressed(), cards().length]).toEqual([['Mây Xanh Thủ Đức'], 0]);
    await reply([ROOMS[0]], 'c2');
    expect(cards()).toHaveLength(1);
  });

  it('quản lý cụm: không có Thêm cụm rạp, vẫn sửa cụm và thêm phòng được', async () => {
    const { boot, named, hrefs, click, $ } = await setup([Q1], ['CINEMA_MANAGER']);
    await boot();
    expect([named('Thêm cụm rạp'), hrefs('Thêm phòng')]).toEqual([[], ['/cum-rap/c1/phong-moi']]);
    await click('Sửa thông tin cụm');
    expect(text($('.cb-dialog__title'))).toBe('Sửa thông tin cụm');
  });

  describe('rạp chưa có cụm', () => {
    it('chủ rạp thêm được cụm đầu tiên', async () => {
      const { goto, ctrl, settle, click, named, type, list, one, after, reply, pressed, $ } = await setup([]);
      await goto();
      expect(text($('.cb-state__title'))).toBe('Rạp chưa có cụm nào');
      expect(named('Thêm cụm rạp').map((b) => !!b.closest('.cb-state'))).toEqual([false, true]);
      expect([$('.cb-skel'), $('nav[aria-label="Cụm rạp"]')]).toEqual([null, null]);
      ctrl.verify();
      named('Thêm cụm rạp')[1].focus();
      named('Thêm cụm rạp')[1].click();
      await settle();
      await type('Tên cụm rạp', NEW.name);
      await click('Lưu cụm rạp');
      await list([]);
      await after((r) => r.flush(NEW), one(CINEMAS_URL, 'POST'));
      expect([pressed(), $('.cb-dialog')]).toEqual([['Thử 6b'], null]);
      // nút vừa bấm đã mất cùng màn trống
      expect(document.activeElement).toBe(named('Thêm cụm rạp')[0]);
      await reply([], 'c9', [NEW]);
      expect(text($('.cb-state__title'))).toBe('Cụm này chưa có phòng chiếu');
    });

    it('quản lý cụm không có nút', async () => {
      const { goto, named, $ } = await setup([], ['CINEMA_MANAGER']);
      await goto();
      expect([text($('.cb-state__title')), named('Thêm cụm rạp')]).toEqual(['Rạp chưa có cụm nào', []]);
    });
  });

  it('thêm cụm thứ hai: ô chọn cụm hiện ra ngay và đứng ở cụm mới', async () => {
    const { boot, top, chosen, click, type, list, one, after, reply, picks, pressed, $ } = await setup([Q1]);
    await boot();
    expect(top()).toBeNull();
    await click('Thêm cụm rạp');
    await type('Tên cụm rạp', NEW.name);
    await click('Lưu cụm rạp');
    await list([Q1]);
    await after((r) => r.flush(NEW), one(CINEMAS_URL, 'POST'));
    expect([top()?.options.length, chosen(), pressed(), $('.cb-dialog')]).toEqual([2, 'Thử 6b', ['Thử 6b'], null]);
    await reply([], 'c9', [Q1, NEW]);
    expect([picks().length, pressed(), text($('.cb-state__title'))]).toEqual([2, ['Thử 6b'], 'Cụm này chưa có phòng chiếu']);
  });

  it('thêm cụm mất phản hồi: một cụm, chọn luôn cụm đó', async () => {
    const { boot, click, type, list, one, after, reply, picks, pressed, chosen, ctrl } = await setup([Q1]);
    await boot();
    await click('Thêm cụm rạp');
    await type('Tên cụm rạp', NEW.name);
    await click('Lưu cụm rạp');
    await list([Q1]);
    await after(lost, one(CINEMAS_URL, 'POST'));
    await list([Q1, NEW]);
    expect([picks().length, pressed(), chosen()]).toEqual([2, ['Thử 6b'], 'Thử 6b']);
    await reply([], 'c9', [Q1, NEW]);
    ctrl.verify();
  });

  it('sửa cụm: thanh trên, cột trái, thẻ đầu đổi ngay, phòng không nháy', async () => {
    const { boot, click, type, one, after, chosen, pressed, cards, $ } = await setup();
    await boot();
    const card = cards()[0];
    await click('Sửa thông tin cụm');
    await type('Tên cụm rạp', 'Mây Xanh Bến Thành');
    await click('Lưu cụm rạp');
    await after((r) => r.flush({ ...Q1, name: 'Mây Xanh Bến Thành' }), one(`${CINEMAS_URL}/c1`, 'PUT'));
    expect([chosen(), pressed(), text($('#rooms-h')), $('.cb-dialog')]).toEqual(['Mây Xanh Bến Thành', ['Mây Xanh Bến Thành'], 'Mây Xanh Bến Thành', null]);
    expect(cards()[0]).toBe(card);
  });

  it('60 giây hỏi lại: số suất, số phòng mới; riêng danh sách cụm lỗi thì giữ bản cũ, không báo', async () => {
    const { boot, beat, reply, cards, picks, one, after, $ } = await setup();
    await boot();
    await beat();
    await reply([{ ...ROOMS[0], onSaleShows: 10 }, ...ROOMS.slice(1), roomOf('Phòng 6', LAYOUTS.p1)], 'c1', [{ ...Q1, roomCount: 4 }, TD]);
    expect([text(cards()[0].querySelector('.cb-badge')), cards().length, text(picks()[0])]).toEqual(['10 suất đang bán', 4, expect.stringContaining('4 phòng')]);
    await beat();
    one(roomsUrl('c1')).flush(ROOMS);
    await after(down, one(CINEMAS_URL));
    expect([cards().length, picks().length, $('.cb-live, .cb-state, app-stale-banner')]).toEqual([3, 2, null]);
  });

  it('đang tải thì có khung xương; lần đầu lỗi thì có Thử lại', async () => {
    const { goto, one, after, click, reply, cards, $, $$ } = await setup();
    await goto();
    expect([$('[aria-busy="true"]') !== null, $$('.cb-skel').length > 2, text($('#rooms-h'))]).toEqual([true, true, 'Mây Xanh Quận 1']);
    one(CINEMAS_URL).flush([Q1, TD]);
    await after(down, one(roomsUrl('c1')));
    expect(text($('.cb-state__desc'))).toBe('Máy chủ không phản hồi khi tải danh sách phòng (mã lỗi 503). Dữ liệu của bạn không bị ảnh hưởng.');
    await click('Thử lại');
    await reply();
    expect([cards().length, $('.cb-state')]).toEqual([3, null]);
  });

  it('mất mạng: dải giờ bản cũ, phòng làm mờ, khóa thêm và sửa cụm; hộp đang mở thì khóa lưu', async () => {
    const { boot, settle, one, named, click, type, $ } = await setup();
    await boot();
    await click('Thêm cụm rạp');
    await type('Tên cụm rạp', NEW.name);
    setOnLine(false);
    await settle();
    lost(one(roomsUrl('c1')));
    lost(one(CINEMAS_URL));
    await settle();
    expect(text($('app-stale-banner'))).toContain('Số liệu bên dưới là bản lúc 19:12 và chưa tự cập nhật.');
    expect($('app-rooms-page')!.firstElementChild).toBe($('app-stale-banner'));
    expect($('.is-old')).not.toBeNull();
    expect(['Thêm cụm rạp', 'Sửa thông tin cụm', 'Lưu cụm rạp'].map((l) => (named(l)[0] as HTMLButtonElement).disabled)).toEqual([true, true, true]);
  });
});
