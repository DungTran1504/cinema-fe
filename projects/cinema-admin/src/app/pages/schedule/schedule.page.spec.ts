import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { MovieView, RoomView, ShowtimeView, StaffRole } from '@cinema/api-client';
import { SessionStore } from '@cinema/staff';
import { AUTH, tokens } from '@cinema/staff/testing';
import { CINEMAS, CINEMAS_URL, TENANT, TENANT_URL } from '../../core/rap.fixture';
import { RapStore } from '../../core/rap.store';
import { DAY, EVE, MOVIES, ROOMS, show } from './schedule.fixture';
import { SchedulePage } from './schedule.page';

const BASE = '/api/v1/core/admin';
const SHOWS = `${BASE}/showtimes`;
const OPEN = `${SHOWS}/open`;
const COPY = `${SHOWS}/copy`;
const PRICES = `${BASE}/cinemas/c1/prices`;
/** 19:12 T4 23/12/2026 giờ VN. */
const NOW = '2026-12-23T12:12:00Z';
const TODAY = '2026-12-23';
const EVERY = 60_000;
const UNSURE_COPY = 'Chưa rõ đã chép xong chưa. Bạn xem lịch bên dưới trước khi chép lại nhé.';

@Component({ template: '' })
class Blank {}

type Day = Record<string, ShowtimeView[]>;
const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const down = (r: TestRequest, status = 503) => r.flush({ code: `HTTP_${status}`, message: 'x', details: {} }, { status, statusText: 'x' });
const lost = (r: TestRequest) => r.error(new ProgressEvent('error'));
const setOnLine = (v: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => v });
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};
const setVisibility = (v: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
  document.dispatchEvent(new Event('visibilitychange'));
};
const on = (...list: ShowtimeView[]) => list.map((s) => ({ ...s, status: 'ON_SALE' }));

const A = show('a', '16:15', 1, 4);
const B = show('b', '18:30', 1, 2);
const C = show('c', '20:45', 1, 3);
const SOLD = show('d', '10:00', 2, 3, { status: 'ON_SALE' });
const LIST = [SOLD, A, B, C];
const stop = (...ids: string[]): MovieView[] => MOVIES.map((m) => (ids.includes(m.id) ? { ...m, status: 'STOPPED' } : m));

async function setup(cinemas = CINEMAS, roles: StaffRole[] = ['TENANT_OWNER']) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'lich-chieu', component: SchedulePage }, { path: '**', component: Blank }]),
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const rap = TestBed.inject(RapStore);
  router.setUpLocationChangeListener();
  const login = TestBed.inject(SessionStore).login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles }));
  await login;
  const load = rap.load();
  ctrl.expectOne(TENANT_URL).flush(TENANT);
  ctrl.expectOne(CINEMAS_URL).flush(cinemas);
  await load;

  const root = harness.fixture.nativeElement as HTMLElement;
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel);
  const $$ = <T extends HTMLElement = HTMLElement>(sel: string) => [...root.querySelectorAll<T>(sel)];
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r));
      await harness.fixture.whenStable();
    }
  };
  const one = (url: string) => {
    const list = ctrl.match((r) => r.url === url);
    expect(list.map((r) => r.request.url)).toEqual([url]);
    return list[0];
  };
  /** Các lời gọi đang chờ của một lượt tải: ba ngày, phòng, phim. */
  const pending = () => ctrl.match((r) => r.method === 'GET').filter((r) => !r.cancelled);
  const answer = (list: TestRequest[], days: Day, rooms: RoomView[] = ROOMS, movies: MovieView[] = MOVIES) => {
    for (const r of list) {
      const { url, params } = r.request;
      if (url === SHOWS) r.flush(days[params.get('date')!] ?? []);
      else r.flush(url === `${BASE}/movies` ? movies : rooms);
    }
  };
  const serve = async (days: Day = { [DAY]: LIST }, rooms?: RoomView[], movies?: MovieView[]) => {
    const list = pending();
    expect(list.length).toBeGreaterThan(0);
    answer(list, days, rooms, movies);
    await settle();
  };
  const fails = async (fail: (r: TestRequest) => void = down) => {
    const list = pending();
    expect(list.length).toBeGreaterThan(0);
    list.forEach((r) => !r.cancelled && fail(r));
    await settle();
  };
  const goto = async (url = `/lich-chieu?ngay=${DAY}`) => {
    await harness.navigateByUrl(url);
    await settle();
  };
  const boot = async (days?: Day, url?: string) => {
    await goto(url);
    await serve(days);
  };
  const beat = async (ms = EVERY) => {
    vi.advanceTimersByTime(ms);
    await settle();
  };
  const button = (label: string) => $$<HTMLButtonElement>('button').find((b) => text(b) === label || b.getAttribute('aria-label') === label);
  const click = async (label: string) => {
    const b = button(label);
    expect([label, b?.disabled]).toEqual([label, false]);
    b!.click();
    await settle();
  };
  const block = (id: string) => {
    const s = LIST.find((x) => x.id === id)!;
    return $$('.cb-tl__show').find((b) => b.getAttribute('aria-label')!.startsWith(`${s.movieTitle}, ${s.roomName}, `))!;
  };
  const press = async (id: string, init: MouseEventInit = {}) => {
    block(id).dispatchEvent(new MouseEvent('click', { bubbles: true, ...init }));
    await settle();
  };
  const bar = () => $('.lc-bar');
  const chosen = () => $$('.cb-tl__show--selected').map((b) => b.getAttribute('aria-label')!.split(',')[0]);
  const notices = () => $$('.lc-notice').map((n) => [n.className.match(/ad-banner--(\w+)/)?.[1] ?? 'warning', text(n)]);
  const dates = (list: TestRequest[]) => list.filter((r) => r.request.url === SHOWS).map((r) => r.request.params.get('date'));
  return { harness, ctrl, router, rap, $, $$, settle, one, pending, answer, serve, fails, goto, boot, beat, button, click, block, press, bar, chosen, notices, dates };
}

describe('SchedulePage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
    vi.setSystemTime(new Date(NOW));
    setOnLine(true);
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    setOnLine(true);
  });

  describe('xem lịch', () => {
    it('hỏi cả hôm trước, hôm sau; nhịp 60 giây hỏi lại cả phim, chỉ phòng là không', async () => {
      const { goto, pending, answer, settle, beat, dates, $ } = await setup();
      await goto();
      expect($('[aria-busy="true"]')).not.toBeNull();
      const first = pending();
      expect(first.map((r) => r.request.url).sort()).toEqual([`${BASE}/cinemas/c1/rooms`, `${BASE}/movies`, SHOWS, SHOWS, SHOWS]);
      expect([dates(first), first.find((r) => r.request.url === SHOWS)!.request.params.get('cinemaId')]).toEqual([[EVE, DAY, '2026-12-26'], 'c1']);
      answer(first, { [DAY]: LIST });
      await settle();
      expect($('[aria-busy="true"]')).toBeNull();
      await beat();
      expect(pending().map((r) => r.request.url).sort()).toEqual([`${BASE}/movies`, SHOWS, SHOWS, SHOWS]);
    });

    it('đúng chữ, phòng, suất của ngày đang xem', async () => {
      const { boot, $, $$, button } = await setup();
      await boot({ [DAY]: LIST, [EVE]: [show('e', '22:30', 2, 1, { day: EVE })] });
      expect([text($('h1')), text($('.ad-sub'))]).toEqual([
        'Lịch chiếu',
        'Mỗi hàng là một phòng. Bấm vào chỗ trống để tạo suất, giữ Shift để chọn nhiều suất.',
      ]);
      expect(text($('.lc-date'))).toBe('Thứ Sáu, 25/12/2026');
      expect(text($('.lc-legend'))).toBe('NhápĐang bánĐã đóngPhần nhạt cuối khối = 15 phút dọn phòng');
      expect($$('.cb-tl__room').map((r) => [...r.children].map(text))).toEqual([['Phòng 1', '2 ghế'], ['Phòng 2', '2 ghế']]);
      expect($$('.cb-tl__show').map((b) => b.getAttribute('aria-label'))).toEqual([
        'Biệt Đội Mèo Mây, Phòng 1, 16:15 đến 17:47, Nháp',
        'Mùa Hè Ở Phố Cũ, Phòng 1, 18:30 đến 20:15, Nháp',
        'Bóng Đêm Thứ Bảy, Phòng 1, 20:45 đến 22:23, Nháp',
        'Bóng Đêm Thứ Bảy, Phòng 2, 10:00 đến 11:38, Đang bán',
      ]);
      expect(['Ngày trước', 'Ngày sau', 'Hôm nay', 'Sao chép từ ngày trước', 'Tạo suất'].map((l) => button(l)?.disabled)).toEqual([false, false, false, false, false]);
      expect([$('.cb-tl__now'), $('.lc-none'), $('.lc-bar'), $('.cb-error, app-stale-banner')]).toEqual([null, null, null, null]);
    });

    it('?ngay= sai thì xem hôm nay, có vạch giờ hiện tại', async () => {
      const { boot, $, router } = await setup();
      await boot({}, '/lich-chieu?ngay=2026-02-31');
      expect([text($('.lc-date')), text($('.cb-tl__now'))]).toEqual(['Thứ Tư, 23/12/2026', '19:12']);
      expect(router.url).toBe('/lich-chieu?ngay=2026-02-31');
    });

    it('đổi ngày đi qua URL, nút Quay lại của trình duyệt chạy được', async () => {
      const { boot, click, serve, settle, router, $ } = await setup();
      await boot();
      await click('Ngày sau');
      await serve();
      expect([router.url, text($('.lc-date'))]).toEqual(['/lich-chieu?ngay=2026-12-26', 'Thứ Bảy, 26/12/2026']);
      TestBed.inject(Location).back();
      await settle();
      await serve();
      expect(text($('.lc-date'))).toBe('Thứ Sáu, 25/12/2026');
      await click('Ngày trước');
      await serve();
      expect(router.url).toBe(`/lich-chieu?ngay=${EVE}`);
      await click('Hôm nay');
      await serve();
      expect([router.url, text($('.lc-date'))]).toEqual(['/lich-chieu', 'Thứ Tư, 23/12/2026']);
    });

    it('ngày không có suất: vẫn vẽ phòng, có dòng nhắc', async () => {
      const { boot, click, serve, $, $$ } = await setup();
      await boot({});
      expect($$('.cb-tl__room')).toHaveLength(2);
      expect(text($('.lc-none'))).toBe('Ngày này chưa có suất nào. Bạn bấm vào chỗ trống để tạo suất, hoặc sao chép từ ngày trước.');
      await click('Hôm nay');
      await serve({});
      await click('Ngày trước');
      await serve({});
      expect(text($('.lc-none'))).toBe('Ngày này không có suất nào.');
    });

    it('cụm chưa có phòng; rạp chưa có cụm', async () => {
      const a = await setup();
      await a.goto();
      await a.serve({}, []);
      expect(text(a.$('.cb-state__title'))).toBe('Cụm này chưa có phòng chiếu');
      expect([text(a.$('.cb-state a')), a.$('.cb-state a')?.getAttribute('href')]).toEqual(['Thêm phòng', '/cum-rap/c1/phong-moi']);
      expect([a.$('cb-schedule-timeline'), a.button('Tạo suất')!.disabled, a.button('Sao chép từ ngày trước')!.disabled]).toEqual([null, true, true]);
      TestBed.resetTestingModule();
      const b = await setup([]);
      await b.goto();
      expect(text(b.$('.cb-state__title'))).toBe('Rạp chưa có cụm nào');
      expect(b.button('Tạo suất')!.disabled).toBe(true);
      expect([text(b.$('.cb-state a')), b.$('.cb-state a')?.getAttribute('href')]).toEqual(['Thêm cụm rạp', '/cum-rap']);
      b.ctrl.verify();
      TestBed.resetTestingModule();
      const c = await setup([], ['CINEMA_MANAGER']);
      await c.goto();
      expect([text(c.$('.cb-state__title')), c.$('.cb-state a')]).toEqual(['Rạp chưa có cụm nào', null]);
    });

    it('suất ở phòng vừa thêm: hỏi lại phòng rồi mới vẽ', async () => {
      const { boot, beat, pending, answer, settle, $$ } = await setup();
      await boot();
      await beat();
      answer(pending(), { [DAY]: [...LIST, show('z', '09:00', 3, 1)] });
      await settle();
      const again = pending();
      expect(again.map((r) => r.request.url)).toEqual([`${BASE}/cinemas/c1/rooms`]);
      answer(again, {}, [...ROOMS, { ...ROOMS[1], id: 'r3', name: 'Phòng 3' }]);
      await settle();
      expect($$('.cb-tl__room b').map(text)).toEqual(['Phòng 1', 'Phòng 2', 'Phòng 3']);
      expect($$('.cb-tl__show')).toHaveLength(5);
    });
  });

  describe('dấu chỉ bán ở quầy', () => {
    const labels = (t: Awaited<ReturnType<typeof setup>>) => t.$$('.cb-tl__show').map((b) => b.getAttribute('aria-label')!).filter((l) => l.includes('quầy'));
    const legend = (t: Awaited<ReturnType<typeof setup>>) => t.$$('.lc-legend > .ad-row').map(text);
    const MARK = 'Bóng Đêm Thứ Bảy, Phòng 2, 10:00 đến 11:38, Đang bán, chỉ bán ở quầy';

    it('suất đang bán của phim đã ngừng chiếu: có dấu, chú thích và dòng Bán vé; suất nháp, đã đóng, phim đang chiếu thì không', async () => {
      const t = await setup();
      await t.goto();
      const closed = show('x', '13:00', 2, 3, { status: 'CLOSED' });
      await t.serve({ [DAY]: [...LIST, closed, show('y', '16:00', 2, 1, { status: 'ON_SALE' })] }, undefined, stop('m3'));
      expect([labels(t), legend(t)]).toEqual([[MARK], ['Nháp', 'Đang bán', 'Chỉ bán ở quầy', 'Đã đóng']]);
      await t.press('d');
      expect([text(t.$('.cb-dl dt:last-of-type')), text(t.$('.cb-dl dd:last-of-type'))]).toEqual(['Bán vé', 'Chỉ ở quầy, vì phim đã ngừng chiếu']);
      await t.press('c');
      expect(t.$$('.cb-dl dt').map(text)).not.toContain('Bán vé');
    });

    it('ngày không có suất như vậy thì không có chú thích', async () => {
      const t = await setup();
      await t.goto();
      // phim đã ngừng chiếu chỉ còn suất nháp ở ngày này, suất đang bán ở ngày khác
      await t.serve({ [DAY]: [A, B, C], [EVE]: [show('e', '10:00', 2, 3, { day: EVE, status: 'ON_SALE' })] }, undefined, stop('m3'));
      expect([labels(t), legend(t)]).toEqual([[], ['Nháp', 'Đang bán', 'Đã đóng']]);
    });

    it('phim bị ngừng chiếu giữa hai lượt tải: lượt sau suất có dấu chỉ bán ở quầy, chiếu lại thì hết dấu', async () => {
      const t = await setup();
      await t.boot();
      expect(labels(t)).toEqual([]);
      await t.beat();
      await t.serve(undefined, undefined, stop('m3'));
      expect([labels(t), legend(t)]).toEqual([[MARK], ['Nháp', 'Đang bán', 'Chỉ bán ở quầy', 'Đã đóng']]);
      await t.beat();
      await t.serve();
      expect([labels(t), legend(t)]).toEqual([[], ['Nháp', 'Đang bán', 'Đã đóng']]);
    });

    /** Trả lời đủ các suất, để riêng lượt hỏi phim cho test xử lý. */
    const withoutMovies = async (t: Awaited<ReturnType<typeof setup>>, days: Day) => {
      const list = t.pending();
      const movies = list.filter((r) => r.request.url === `${BASE}/movies`);
      expect(movies).toHaveLength(1);
      t.answer(list.filter((r) => r !== movies[0]), days);
      return movies[0];
    };

    it('hỏi lại phim bị lỗi: giữ danh sách cũ, suất vẫn cập nhật', async () => {
      const t = await setup();
      await t.goto();
      await t.serve(undefined, undefined, stop('m3'));
      // lỗi nhiều lần liền cũng không thành mất mạng
      for (let i = 0; i < 4; i++) {
        await t.beat();
        down(await withoutMovies(t, { [DAY]: [SOLD, ...on(A), B, C] }));
        await t.settle();
      }
      expect([labels(t), t.block('a').getAttribute('aria-label')]).toEqual([[MARK], 'Biệt Đội Mèo Mây, Phòng 1, 16:15 đến 17:47, Đang bán']);
      expect([t.$('.ad-head .cb-live'), t.$('app-stale-banner'), t.button('Tạo suất')!.disabled]).toEqual([null, null, false]);
    });

    it('hỏi phim được, được, rồi lỗi: theo danh sách mới nhất, không lùi về bản đầu', async () => {
      const t = await setup();
      await t.boot();
      await t.beat();
      await t.serve(undefined, undefined, stop('m3'));
      expect(labels(t)).toEqual([MARK]);
      await t.beat();
      down(await withoutMovies(t, { [DAY]: LIST }));
      await t.settle();
      expect(labels(t)).toEqual([MARK]);
    });

    it('hỏi lại phim bị treo: thôi chờ sau 5 giây, suất vẫn cập nhật', async () => {
      const t = await setup();
      await t.goto();
      await t.serve(undefined, undefined, stop('m3'));
      await t.beat();
      const movies = await withoutMovies(t, { [DAY]: [SOLD, ...on(A), B, C] });
      await t.beat(5000);
      expect([movies.cancelled, labels(t), t.block('a').getAttribute('aria-label')]).toEqual([true, [MARK], 'Biệt Đội Mèo Mây, Phòng 1, 16:15 đến 17:47, Đang bán']);
      expect(t.$('.ad-head .cb-live')).toBeNull();
    });

    it('đổi ngày mà hỏi phim lỗi: vẫn vẽ lịch theo danh sách phim đang có', async () => {
      const t = await setup();
      await t.goto();
      await t.serve(undefined, undefined, stop('m3'));
      await t.click('Ngày sau');
      down(await withoutMovies(t, { '2026-12-26': [show('n', '10:00', 2, 3, { day: '2026-12-26', status: 'ON_SALE' })] }));
      await t.settle();
      expect([labels(t), t.$('.cb-state__title')]).toEqual([[MARK], null]);
    });
  });

  it('hiện lại tab thì tải lại cả phòng, theo ngày mới nếu đã qua 0 giờ', async () => {
    const { boot, pending, dates, settle } = await setup();
    await boot({}, '/lich-chieu');
    setVisibility('hidden');
    vi.setSystemTime(new Date('2026-12-24T01:00:00Z'));
    setVisibility('visible');
    await settle();
    const list = pending();
    expect(dates(list)).toEqual([TODAY, EVE, DAY]);
    expect(list.map((r) => r.request.url)).toContain(`${BASE}/cinemas/c1/rooms`);
  });

  describe('lỗi và mất mạng', () => {
    it.each([
      ['phòng', (url: string) => url.endsWith('/rooms')],
      ['phim', (url: string) => url.endsWith('/movies')],
      ['suất hôm trước', (url: string) => url === SHOWS],
    ])('%s lỗi thì không vẽ lịch thiếu, Thử lại tải đủ', async (_, broken) => {
      const { goto, pending, answer, settle, click, serve, button, $, $$ } = await setup();
      await goto();
      const list = pending();
      const bad = list.find((r) => broken(r.request.url))!;
      answer(list.filter((r) => r !== bad), { [DAY]: LIST });
      down(bad);
      await settle();
      expect([text($('.cb-state__title')), $('cb-schedule-timeline')]).toEqual(['Không tải được dữ liệu', null]);
      expect(text($('.cb-state__desc'))).toBe('Máy chủ không phản hồi khi tải lịch chiếu (mã lỗi 503). Dữ liệu của bạn không bị ảnh hưởng.');
      expect([button('Tạo suất')!.disabled, button('Sao chép từ ngày trước')!.disabled]).toEqual([true, true]);
      await click('Thử lại');
      await serve();
      expect($$('.cb-tl__show')).toHaveLength(4);
    });

    it('không có quyền ở cụm', async () => {
      const { goto, fails, $ } = await setup();
      await goto();
      await fails((r) => down(r, 403));
      expect(text($('.cb-state__title'))).toBe('Bạn không có quyền xem trang này');
      expect(text($('.cb-state__desc'))).toBe('Tài khoản của bạn chưa được cấp quyền xem lịch chiếu của cụm này. Liên hệ chủ rạp nếu bạn cần quyền này.');
    });

    it('mất mạng: giữ lịch cũ, khóa Mở bán, Chép, Tạo suất và chỗ trống; có mạng lại thì mở', async () => {
      const { boot, click, serve, fails, settle, button, chosen, $, $$ } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      const locked = () => ['Mở bán 3 suất', 'Sao chép từ ngày trước', 'Tạo suất'].map((l) => button(l)?.disabled);
      expect(locked()).toEqual([false, false, false]);
      expect($('.cb-tl__lane')!.title).toBe('Bấm vào chỗ trống để tạo suất');
      setOnLine(false);
      await settle();
      await fails(lost);
      expect($('app-schedule-page')!.firstElementChild).toBe($('app-stale-banner'));
      expect(text($('app-stale-banner'))).toContain('là bản lúc 19:12');
      expect(locked()).toEqual([true, true, true]);
      expect([$('.cb-tl__lane')!.title, $('.is-old') !== null, $$('.cb-tl__show').length, chosen().length]).toEqual(['', true, 4, 3]);
      setOnLine(true);
      await settle();
      await serve();
      expect(locked()).toEqual([false, false, false]);
      expect([$('app-stale-banner'), $('.is-old')]).toEqual([null, null]);
    });

    it('hỏi lại lỗi một lần: báo đang kết nối lại, lịch còn nguyên', async () => {
      const { boot, beat, fails, button, $, $$ } = await setup();
      await boot();
      await beat();
      await fails();
      expect([text($('.ad-head .cb-live')), $$('.cb-tl__show').length, button('Tạo suất')!.disabled]).toEqual(['Đang kết nối lại…', 4, false]);
    });
  });

  describe('chọn suất', () => {
    it('Shift + bấm là chọn; đã chọn rồi thì bấm thường cũng là chọn; Bỏ chọn', async () => {
      const { boot, press, click, chosen, bar, block } = await setup();
      await boot();
      await press('a');
      expect([chosen(), bar()]).toEqual([[], null]);
      await press('a', { shiftKey: true });
      expect(text(bar())).toBe('Đã chọn 1 suất nháp16:15 Biệt Đội Mèo MâyBỏ chọnMở bán 1 suất');
      await press('c');
      await press('d', { shiftKey: true });
      expect(chosen()).toEqual(['Biệt Đội Mèo Mây', 'Bóng Đêm Thứ Bảy']);
      expect(text(bar())).toContain('Đã chọn 2 suất nháp16:15 Biệt Đội Mèo Mây · 20:45 Bóng Đêm Thứ Bảy');
      expect(block('a').getAttribute('aria-pressed')).toBe('true');
      await press('a');
      expect(chosen()).toEqual(['Bóng Đêm Thứ Bảy']);
      await click('Bỏ chọn');
      expect([chosen(), bar()]).toEqual([[], null]);
    });

    it('nút chọn tất cả chỉ hiện khi còn suất nháp chưa chọn; suất nháp đã qua giờ không tính', async () => {
      const { boot, click, button, chosen, $$ } = await setup();
      const past = show('p', '18:50', 1, 4, { day: TODAY });
      await boot({ [TODAY]: [past, show('q', '21:00', 1, 3, { day: TODAY })] }, '/lich-chieu');
      await click('Chọn tất cả suất nháp (1)');
      expect(chosen()).toEqual(['Bóng Đêm Thứ Bảy']);
      expect($$('button').map(text).filter((t) => t.startsWith('Chọn tất cả'))).toEqual([]);
      expect(button('Mở bán 1 suất')).toBeDefined();
    });

    it('đang chọn mà suất qua giờ đóng bán thì tự bỏ', async () => {
      const { boot, click, chosen, beat } = await setup();
      await boot({ [TODAY]: [show('q', '19:00', 1, 3, { day: TODAY })] }, '/lich-chieu');
      await click('Chọn tất cả suất nháp (1)');
      expect(chosen()).toHaveLength(1);
      vi.setSystemTime(new Date('2026-12-23T12:15:10Z'));
      await beat(30_000);
      expect(chosen()).toEqual([]);
    });

    it('tải lại thì chỉ giữ chọn suất còn nháp', async () => {
      const { boot, click, beat, serve, chosen } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await beat();
      await serve({ [DAY]: [SOLD, A, ...on(B)] });
      expect(chosen()).toEqual(['Biệt Đội Mèo Mây']);
    });

    it('đổi ngày thì bỏ chọn, phản hồi muộn của ngày cũ không đè', async () => {
      const { boot, click, beat, pending, answer, settle, chosen, bar, $$, harness } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await beat();
      const late = pending();
      await click('Ngày sau');
      expect([bar(), $$('.cb-tl__show')]).toEqual([null, []]);
      expect(late.every((r) => r.cancelled)).toBe(false);
      answer(late, { [DAY]: LIST });
      await settle();
      expect($$('.cb-tl__show')).toEqual([]);
      const next = { ...A, id: 'n', startsAt: '2026-12-26T09:15:00Z', endsAt: '2026-12-26T11:02:00Z', salesCloseAt: '2026-12-26T09:30:00Z' };
      answer(pending(), { '2026-12-26': [next] });
      await settle();
      expect([$$('.cb-tl__show').length, chosen()]).toEqual([1, []]);
      // quay lại ngày cũ cũng không còn chọn
      await harness.navigateByUrl(`/lich-chieu?ngay=${DAY}`);
      await settle();
      answer(pending(), { [DAY]: LIST });
      await settle();
      expect([$$('.cb-tl__show').length, chosen()]).toEqual([4, []]);
    });

    it('đổi cụm thì bỏ chọn, tải phòng và lịch của cụm mới', async () => {
      const { boot, click, rap, settle, pending, answer, chosen, $$ } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      rap.selectCinema('c2');
      await settle();
      const list = pending();
      expect(list.map((r) => r.request.url)).toContain(`${BASE}/cinemas/c2/rooms`);
      expect(list.filter((r) => r.request.url === SHOWS).map((r) => r.request.params.get('cinemaId'))).toEqual(['c2', 'c2', 'c2']);
      answer(list, { [DAY]: [A, B] }, [ROOMS[0]]);
      await settle();
      expect([$$('.cb-tl__room').length, $$('.cb-tl__show').length, chosen()]).toEqual([1, 2, []]);
    });
  });

  describe('mở bán', () => {
    it('chọn tất cả rồi mở bán: gửi đủ suất, khóa nút khi đang gửi, tải lại lịch', async () => {
      const { boot, click, one, settle, serve, button, bar, notices, chosen, press } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await click('Mở bán 3 suất');
      const r = one(OPEN);
      expect([r.request.method, r.request.body]).toEqual(['POST', { ids: ['a', 'b', 'c'] }]);
      expect([button('Mở bán 3 suất')!.disabled, button('Mở bán 3 suất')!.getAttribute('aria-busy'), button('Sao chép từ ngày trước')!.disabled]).toEqual([true, 'true', true]);
      expect(button('Bỏ chọn')!.disabled).toBe(true);
      await press('a');
      expect(chosen()).toHaveLength(3);
      r.flush(['a', 'b', 'c'].map((id) => ({ id, ok: true, code: null })));
      await settle();
      await serve({ [DAY]: [SOLD, ...on(A, B, C)] });
      expect([bar(), notices()]).toEqual([null, [['success', 'Đã mở bán 3 suất. Khách thấy các suất này ngay trên trang bán vé.']]]);
      expect(button('Sao chép từ ngày trước')!.disabled).toBe(false);
    });

    it('có suất của phim đã ngừng chiếu: báo suất đó chỉ bán ở quầy', async () => {
      const { goto, click, one, settle, serve, notices } = await setup();
      await goto();
      await serve(undefined, undefined, stop(B.movieId));
      await click('Chọn tất cả suất nháp (3)');
      await click('Mở bán 3 suất');
      one(OPEN).flush(['a', 'b', 'c'].map((id) => ({ id, ok: true, code: null })));
      await settle();
      await serve({ [DAY]: [SOLD, ...on(A, B, C)] }, undefined, stop(B.movieId));
      expect(notices()).toEqual([
        ['success', 'Đã mở bán 3 suất. Khách thấy các suất này ngay trên trang bán vé, trừ 1 suất của phim đã ngừng chiếu: chỉ bán ở quầy.'],
      ]);
    });

    describe('phim đã ngừng chiếu', () => {
      const STOPPED = MOVIES.map((m) => (m.id === B.movieId ? { ...m, status: 'STOPPED' as const } : m));
      const SAID = 'Đã mở bán 3 suất. Khách thấy các suất này ngay trên trang bán vé, trừ 1 suất của phim đã ngừng chiếu: chỉ bán ở quầy.';
      const opening = async () => {
        const t = await setup();
        await t.goto();
        await t.serve(undefined, undefined, STOPPED);
        await t.click('Chọn tất cả suất nháp (3)');
        await t.click('Mở bán 3 suất');
        return { ...t, sent: t.one(OPEN) };
      };

      it('mất phản hồi mà server đã mở hết: vẫn báo suất chỉ bán ở quầy', async () => {
        const { sent, settle, serve, notices } = await opening();
        lost(sent);
        await settle();
        await serve({ [DAY]: [SOLD, ...on(A, B, C)] }, undefined, STOPPED);
        expect(notices()).toEqual([['success', SAID]]);
      });

      it('đổi ngày lúc đang gửi, có kết quả khi ngày kia chưa tải xong: quay lại thông báo vẫn đúng', async () => {
        const { sent, settle, serve, click, notices } = await opening();
        await click('Ngày sau');
        sent.flush(['a', 'b', 'c'].map((id) => ({ id, ok: true, code: null })));
        await settle();
        await click('Ngày trước');
        await serve({ [DAY]: [SOLD, ...on(A, B, C)] }, undefined, STOPPED);
        expect(notices()).toEqual([['success', SAID]]);
      });

      it('mở bán xong mà tải lại lịch lỗi: theo danh sách phim trước khi gửi', async () => {
        const { sent, settle, fails, notices } = await opening();
        sent.flush(['a', 'b', 'c'].map((id) => ({ id, ok: true, code: null })));
        await settle();
        await fails();
        expect(notices()).toEqual([['success', SAID]]);
      });
    });

    it.each([['có phản hồi', false], ['mất phản hồi', true]])('phim vừa ngừng chiếu ở nơi khác rồi mở bán: thông báo ghi chỉ bán ở quầy (%s)', async (_, gone) => {
      const { boot, click, one, settle, serve, notices } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await click('Mở bán 3 suất');
      if (gone) lost(one(OPEN));
      else one(OPEN).flush(['a', 'b', 'c'].map((id) => ({ id, ok: true, code: null })));
      await settle();
      await serve({ [DAY]: [SOLD, ...on(A, B, C)] }, undefined, stop(B.movieId));
      expect(notices()).toEqual([
        ['success', 'Đã mở bán 3 suất. Khách thấy các suất này ngay trên trang bán vé, trừ 1 suất của phim đã ngừng chiếu: chỉ bán ở quầy.'],
      ]);
    });

    it('2 suất được, 1 suất chưa đặt giá: hai dải, suất lỗi vẫn chọn', async () => {
      const { boot, click, one, settle, serve, notices, chosen, press, $, $$ } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await click('Mở bán 3 suất');
      one(OPEN).flush([{ id: 'a', ok: true, code: null }, { id: 'b', ok: false, code: 'PRICE_MISSING' }, { id: 'c', ok: true, code: null }]);
      await settle();
      await serve({ [DAY]: [SOLD, B, ...on(A, C)] });
      expect(notices()).toEqual([
        ['success', 'Đã mở bán 2 suất. Khách thấy các suất này ngay trên trang bán vé.'],
        ['danger', 'Chưa mở bán được 1 suất: 18:30 Mùa Hè Ở Phố Cũ (chưa đặt giá ghế) Bạn sửa giá trong từng suất nhé. Suất tạo sau thì lấy sẵn giá từ Bảng giá.'],
      ]);
      expect($$('.lc-notice a').map((a) => [text(a), a.getAttribute('href')])).toEqual([['Bảng giá', '/bang-gia']]);
      expect([$('.ad-banner--success')!.getAttribute('role'), $('.ad-banner--danger')!.getAttribute('role')]).toEqual(['status', 'alert']);
      expect(chosen()).toEqual(['Mùa Hè Ở Phố Cũ']);
      // chọn lại thì dải cũ hết nghĩa
      await press('b');
      expect([notices(), chosen()]).toEqual([[], []]);
    });

    it('mở xong mà tải lại lịch lỗi: suất đã mở vẫn rời lựa chọn', async () => {
      const { boot, click, one, settle, fails, notices, chosen, $ } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await click('Mở bán 3 suất');
      one(OPEN).flush([{ id: 'a', ok: true, code: null }, { id: 'b', ok: false, code: 'SYNC_FAILED' }, { id: 'c', ok: true, code: null }]);
      await settle();
      await fails();
      expect(chosen()).toEqual(['Mùa Hè Ở Phố Cũ']);
      expect(notices().map((n) => n[0])).toEqual(['success', 'danger']);
      // lỗi khác thì không nhắc tới giá
      expect($('.lc-notice a')).toBeNull();
    });

    it('mở bán mất phản hồi: tải lại, chỉ giữ chọn suất còn nháp', async () => {
      const { boot, click, one, settle, serve, notices, chosen, button, ctrl } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await click('Mở bán 3 suất');
      lost(one(OPEN));
      await settle();
      await serve({ [DAY]: [SOLD, B, ...on(A, C)] });
      expect(notices()).toEqual([
        ['success', 'Đã mở bán 2 suất. Khách thấy các suất này ngay trên trang bán vé.'],
        ['warning', 'Chưa rõ đã mở bán xong chưa. Suất nào còn Nháp bên dưới thì bạn mở bán lại nhé.'],
      ]);
      expect([chosen(), button('Mở bán 1 suất')!.disabled]).toEqual([['Mùa Hè Ở Phố Cũ'], false]);
      ctrl.verify();
    });

    it('mất phản hồi mà server đã mở hết thì báo xong, không báo lỗi', async () => {
      const { boot, click, one, settle, serve, notices, bar } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await click('Mở bán 3 suất');
      down(one(OPEN), 504);
      await settle();
      await serve({ [DAY]: [SOLD, ...on(A, B, C)] });
      expect([bar(), notices()]).toEqual([null, [['success', 'Đã mở bán 3 suất. Khách thấy các suất này ngay trên trang bán vé.']]]);
    });

    it('mất phản hồi rồi tải lại cũng lỗi: chưa rõ, giữ nguyên lựa chọn', async () => {
      const { boot, click, one, settle, fails, notices, chosen } = await setup();
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await click('Mở bán 3 suất');
      lost(one(OPEN));
      await settle();
      await fails(lost);
      expect([notices().map((n) => n[0]), chosen().length]).toEqual([['warning'], 3]);
    });

    it('bị từ chối cả lời gọi thì ghi lý do', async () => {
      const { boot, press, click, one, settle, serve, notices, chosen } = await setup();
      await boot();
      await press('a', { shiftKey: true });
      await click('Mở bán 1 suất');
      one(OPEN).flush({ code: 'FORBIDDEN', message: 'x', details: {} }, { status: 403, statusText: 'x' });
      await settle();
      await serve();
      expect(notices()).toEqual([['danger', 'Chưa mở bán được 1 suất: 16:15 Biệt Đội Mèo Mây (không có quyền ở cụm này)']]);
      expect(chosen()).toHaveLength(1);
    });

    it('đổi ngày lúc đang gửi: kết quả không hiện sang ngày khác, quay lại mới thấy', async () => {
      const { boot, click, one, settle, serve, notices, button, chosen, ctrl } = await setup();
      const next = show('n', '20:45', 1, 3, { day: '2026-12-26' });
      await boot();
      await click('Chọn tất cả suất nháp (3)');
      await click('Mở bán 3 suất');
      const r = one(OPEN);
      await click('Ngày sau');
      await serve({ '2026-12-26': [next] });
      await click('Chọn tất cả suất nháp (1)');
      expect(button('Mở bán 1 suất')!.disabled).toBe(false);
      r.flush([{ id: 'a', ok: true, code: null }, { id: 'b', ok: true, code: null }, { id: 'c', ok: false, code: 'NOT_FOUND' }]);
      await settle();
      expect([notices(), chosen()]).toEqual([[], ['Bóng Đêm Thứ Bảy']]);
      // lịch của ngày đang xem không phải tải lại vì việc của ngày khác
      ctrl.verify();
      await click('Ngày trước');
      await serve({ [DAY]: [SOLD, ...on(A, B)] });
      expect(notices().map((n) => n[1])).toEqual([
        'Đã mở bán 2 suất. Khách thấy các suất này ngay trên trang bán vé.',
        'Chưa mở bán được 1 suất: 20:45 Bóng Đêm Thứ Bảy (suất không còn)',
      ]);
      // đã xem rồi, đi ngày khác quay lại thì thôi
      await click('Ngày sau');
      await serve({});
      await click('Ngày trước');
      await serve();
      expect(notices()).toEqual([]);
    });
  });

  describe('chép lịch', () => {
    const E1 = show('e1', '09:00', 1, 1, { day: EVE, status: 'ON_SALE' });
    const E2 = show('e2', '13:00', 1, 2, { day: EVE, status: 'CLOSED' });
    const E3 = show('e3', '20:00', 2, 3, { day: EVE });
    const GONE = show('e4', '22:00', 2, 3, { day: EVE, status: 'CANCELLED' });
    const EVE_LIST = { [EVE]: [E1, E2, E3, GONE] };

    it('hỏi lại đủ ngày nguồn, ngày đích, số suất; chép 3 suất, 1 trùng', async () => {
      const { boot, click, one, settle, serve, notices, button, $ } = await setup();
      await boot(EVE_LIST);
      await click('Sao chép từ ngày trước');
      expect(text($('.cb-dialog__title'))).toBe('Sao chép lịch ngày 24/12?');
      expect(text($('.cb-dialog__desc'))).toBe(
        'Chép 3 suất của Thứ Năm, 24/12/2026 sang Thứ Sáu, 25/12/2026, ở trạng thái Nháp. Suất nào trùng giờ với lịch đang có thì bỏ qua.',
      );
      await click('Chép 3 suất');
      const r = one(COPY);
      expect([r.request.method, r.request.body]).toEqual(['POST', { cinemaId: 'c1', fromDate: EVE, toDate: DAY }]);
      expect([button('Chép 3 suất')!.disabled, button('Đóng'), button('Để sau')!.disabled]).toEqual([true, undefined, true]);
      r.flush([{ sourceId: 'e1', newId: 'n1', code: null }, { sourceId: 'e2', newId: 'n2', code: null }, { sourceId: 'e3', newId: null, code: 'SHOWTIME_OVERLAP' }]);
      await settle();
      await serve({ ...EVE_LIST, [DAY]: [show('n1', '09:00', 1, 1), show('n2', '13:00', 1, 2)] });
      expect($('.cb-dialog')).toBeNull();
      expect(notices()).toEqual([['warning', 'Đã chép 2 suất từ 24/12. Bỏ 1 suất vì trùng giờ: 20:00 Phòng 2']]);
      expect(button('Chọn tất cả suất nháp (2)')).toBeDefined();
    });

    it.each([['mất mạng', lost], ['server lỗi giữa chừng', (r: TestRequest) => down(r, 502)]])('chép mất phản hồi (%s): tải lại lịch, không gửi lại', async (_, fail) => {
      const { boot, click, one, settle, serve, notices, ctrl, $, $$ } = await setup();
      await boot(EVE_LIST);
      await click('Sao chép từ ngày trước');
      await click('Chép 3 suất');
      fail(one(COPY));
      await settle();
      await serve({ ...EVE_LIST, [DAY]: [show('n1', '09:00', 1, 1)] });
      expect([$('.cb-dialog'), notices(), $$('.cb-tl__show').length]).toEqual([null, [['warning', UNSURE_COPY]], 1]);
      ctrl.verify();
    });

    it('bị từ chối thì hiện lời của server', async () => {
      const { boot, click, one, settle, serve, notices } = await setup();
      await boot(EVE_LIST);
      await click('Sao chép từ ngày trước');
      await click('Chép 3 suất');
      one(COPY).flush({ code: 'FORBIDDEN', message: 'Không có quyền ở cụm rạp này', details: {} }, { status: 403, statusText: 'x' });
      await settle();
      await serve(EVE_LIST);
      expect(notices()).toEqual([['danger', 'Chưa chép được lịch. Không có quyền ở cụm rạp này']]);
    });

    it('ngày nguồn không có suất thì báo, không gọi', async () => {
      const { boot, click, ctrl, button, $ } = await setup();
      await boot({ [EVE]: [GONE], [DAY]: LIST });
      await click('Sao chép từ ngày trước');
      expect([text($('.cb-dialog__title')), text($('.cb-dialog__desc'))]).toEqual(['Không có suất để chép', 'Thứ Năm, 24/12/2026 không có suất nào.']);
      expect(button('Chép 0 suất')).toBeUndefined();
      $('.cb-dialog__actions button')!.click();
      ctrl.verify();
    });

    it('chép vào hôm nay: nhắc số suất đã qua giờ; ngày đã qua thì khóa nút', async () => {
      const { boot, click, serve, button, $ } = await setup();
      const eve = '2026-12-22';
      const list = [show('e1', '09:00', 1, 1, { day: eve }), show('e2', '18:50', 2, 1, { day: eve }), show('e3', '22:00', 1, 1, { day: eve })];
      await boot({ [eve]: list }, '/lich-chieu');
      await click('Sao chép từ ngày trước');
      expect(text($('.cb-dialog__body'))).toBe('2 suất có giờ đã qua, chép xong cũng không mở bán được.');
      await click('Để sau');
      expect($('.cb-dialog')).toBeNull();
      await click('Ngày trước');
      await serve({ '2026-12-21': list });
      expect([button('Sao chép từ ngày trước')!.disabled, button('Tạo suất')!.disabled]).toEqual([true, true]);
    });

    it('đổi ngày lúc đang chép: hộp đóng, kết quả gắn với ngày đã chép', async () => {
      const { boot, click, one, settle, serve, goto, notices, $ } = await setup();
      await boot(EVE_LIST);
      await click('Sao chép từ ngày trước');
      await click('Chép 3 suất');
      const r = one(COPY);
      await goto('/lich-chieu?ngay=2026-12-26');
      await serve({ [DAY]: [show('n1', '09:00', 1, 1)] });
      expect($('.cb-dialog')).toBeNull();
      await click('Sao chép từ ngày trước');
      r.flush([{ sourceId: 'e1', newId: 'n1', code: null }]);
      await settle();
      expect([notices(), text($('.cb-dialog__title'))]).toEqual([[], 'Sao chép lịch ngày 25/12?']);
      await goto();
      await serve(EVE_LIST);
      expect(notices()).toEqual([['success', 'Đã chép 1 suất từ 24/12.']]);
    });
  });

  describe('tạo, sửa, hủy suất', () => {
    const NEW = show('new', '21:45', 2, 4, { prices: { NORMAL: 75_000 } });
    /** Bấm vào chỗ trống lúc `hm`; trục bắt đầu 08:00, mỗi giờ 60px. */
    const laneAt = async (t: Awaited<ReturnType<typeof setup>>, roomNo: number, hm: string) => {
      const [h, m] = hm.split(':').map(Number);
      t.$$('.cb-tl__lane')[roomNo - 1].dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: (h - 8) * 60 + m }));
      await t.settle();
    };
    const control = (t: Awaited<ReturnType<typeof setup>>, label: string) =>
      t.$$('.cb-dialog .cb-field').find((f) => text(f.querySelector('label')) === label)!.querySelector<HTMLInputElement & HTMLSelectElement>('input, select')!;
    /** Bấm chỗ trống Phòng 2 lúc 21:45 rồi chọn Biệt Đội Mèo Mây. */
    const fill = async (t: Awaited<ReturnType<typeof setup>>) => {
      await laneAt(t, 2, '21:45');
      t.one(PRICES).flush({ NORMAL: 75_000, VIP: 95_000, COUPLE: 180_000 });
      const movie = control(t, 'Phim');
      movie.value = 'm4';
      movie.dispatchEvent(new Event('change', { bubbles: true }));
      await t.settle();
    };

    it('bấm chỗ trống Phòng 2 21:45: form có sẵn phòng, giờ; lưu thì suất hiện ngay trên lịch', async () => {
      const t = await setup();
      await t.boot();
      await fill(t);
      expect([text(t.$('.cb-dialog__title')), text(control(t, 'Phòng').selectedOptions[0]), control(t, 'Giờ bắt đầu').value]).toEqual(['Tạo suất chiếu', 'Phòng 2 · 2 ghế', '21:45']);
      await t.click('Lưu nháp');
      const r = t.one(SHOWS);
      expect([r.request.method, r.request.body.startsAt]).toEqual(['POST', NEW.startsAt]);
      r.flush(NEW);
      await t.settle();
      expect([t.$('.cb-dialog'), t.notices()]).toEqual([null, [['success', 'Đã lưu nháp suất 21:45 Biệt Đội Mèo Mây ở Phòng 2.']]]);
      await t.serve({ [DAY]: [...LIST, NEW] });
      expect(t.$$('.cb-tl__show').map((b) => b.getAttribute('aria-label'))).toContain('Biệt Đội Mèo Mây, Phòng 2, 21:45 đến 23:17, Nháp');
      t.ctrl.verify();
    });

    it('nút Tạo suất mở form ở phòng đầu; đổi ngày thì form tự đóng', async () => {
      const t = await setup();
      await t.boot();
      await t.click('Tạo suất');
      t.one(PRICES).flush({ NORMAL: 0, VIP: 0, COUPLE: 0 });
      expect([text(control(t, 'Phòng').selectedOptions[0]), control(t, 'Giờ bắt đầu').value]).toEqual(['Phòng 1 · 2 ghế', '09:00']);
      await t.goto('/lich-chieu?ngay=2026-12-26');
      expect(t.$('.cb-dialog')).toBeNull();
      await t.serve({});
      expect(t.$('.cb-dialog')).toBeNull();
    });

    it('kiểm trùng với cả suất tối hôm trước và suất sáng sớm hôm sau', async () => {
      const t = await setup();
      await t.boot({ [EVE]: [show('y', '23:00', 2, 1, { day: EVE })], [DAY]: LIST, '2026-12-26': [show('z', '00:30', 2, 2, { day: '2026-12-26' })] });
      await fill(t);
      const clash = async (hm: string) => {
        const time = control(t, 'Giờ bắt đầu');
        time.value = hm;
        time.dispatchEvent(new Event('input', { bubbles: true }));
        await t.settle();
        return text(t.$('.cb-field--error .cb-field__hint'));
      };
      expect([await clash('00:15'), await clash('23:15')]).toEqual([
        'Trùng suất 23:00 Hành Tinh Cuối Cùng, dọn phòng đến 01:23',
        'Trùng suất 00:30 Mùa Hè Ở Phố Cũ, dọn phòng đến 02:30',
      ]);
    });

    it('lưu và mở bán: báo đã mở bán; mở bán không được thì nói đã lưu nháp', async () => {
      const t = await setup();
      await t.boot();
      await fill(t);
      await t.click('Lưu và mở bán');
      t.one(SHOWS).flush(NEW);
      await t.settle();
      t.one(OPEN).flush([{ id: 'new', ok: false, code: 'SYNC_FAILED' }]);
      await t.settle();
      expect(t.notices()).toEqual([['warning', 'Đã lưu nháp nhưng chưa mở bán được: hệ thống đặt vé chưa nhận, thử lại sau']]);
      await t.serve({ [DAY]: LIST });
      await fill(t);
      await t.click('Lưu và mở bán');
      t.one(SHOWS).flush(NEW);
      await t.settle();
      t.one(OPEN).flush([{ id: 'new', ok: true, code: null }]);
      await t.settle();
      expect(t.notices()).toEqual([['success', 'Đã mở bán 1 suất. Khách thấy các suất này ngay trên trang bán vé.']]);
    });

    describe('lưu và mở bán ngay', () => {
      const SEEN = 'Đã mở bán 1 suất. Khách thấy các suất này ngay trên trang bán vé.';
      const HIDDEN = 'Đã mở bán 1 suất. Phim đã ngừng chiếu nên chỉ bán ở quầy, khách không thấy trên trang bán vé.';
      const saveAndOpen = async (t: Awaited<ReturnType<typeof setup>>) => {
        await fill(t);
        await t.click('Lưu và mở bán');
        t.one(SHOWS).flush(NEW);
        await t.settle();
        t.one(OPEN).flush([{ id: 'new', ok: true, code: null }]);
        await t.settle();
      };

      it('phim vừa ngừng chiếu ở nơi khác rồi mở bán: thông báo ghi chỉ bán ở quầy', async () => {
        const t = await setup();
        await t.boot();
        await saveAndOpen(t);
        await t.serve({ [DAY]: [...LIST, ...on(NEW)] }, undefined, stop('m4'));
        expect(t.notices()).toEqual([['success', HIDDEN]]);
      });

      it('phim chọn từ trước đã ngừng chiếu mà tải lại lịch lỗi: theo danh sách trước khi lưu', async () => {
        const t = await setup();
        await t.boot();
        await fill(t);
        await t.beat();
        await t.serve(undefined, undefined, stop('m4'));
        await t.click('Lưu và mở bán');
        t.one(SHOWS).flush(NEW);
        await t.settle();
        t.one(OPEN).flush([{ id: 'new', ok: true, code: null }]);
        await t.settle();
        await t.fails();
        expect(t.notices()).toEqual([['success', HIDDEN]]);
      });

      it('thông báo đã bị bỏ lúc đang tải lại thì không hiện lại', async () => {
        const t = await setup();
        await t.boot();
        await saveAndOpen(t);
        expect(t.notices()).toEqual([['success', SEEN]]);
        await t.press('a', { shiftKey: true });
        expect(t.notices()).toEqual([]);
        await t.serve({ [DAY]: [...LIST, ...on(NEW)] }, undefined, stop('m4'));
        expect(t.notices()).toEqual([]);
      });

      it('sang ngày khác lúc đang tải lại: không hiện ở ngày kia, quay lại cũng thôi', async () => {
        const t = await setup();
        await t.boot();
        await saveAndOpen(t);
        const late = t.pending();
        await t.click('Ngày sau');
        t.answer(late, { [DAY]: [...LIST, ...on(NEW)] }, undefined, stop('m4'));
        await t.settle();
        await t.serve({});
        expect(t.notices()).toEqual([]);
        await t.click('Ngày trước');
        await t.serve();
        expect(t.notices()).toEqual([]);
      });
    });

    it('409 từ server: trang tải lại lịch, form chỉ ra suất vướng', async () => {
      const t = await setup();
      await t.boot();
      await fill(t);
      await t.click('Lưu nháp');
      t.one(SHOWS).flush({ code: 'SHOWTIME_OVERLAP', message: 'Phòng đã có suất chiếu trùng giờ', details: {} }, { status: 409, statusText: 'x' });
      await t.settle();
      await t.serve({ [DAY]: [...LIST, show('z', '21:00', 2, 2)] });
      expect(text(t.$('.cb-dialog .cb-field--error .cb-field__hint'))).toBe('Trùng suất 21:00 Mùa Hè Ở Phố Cũ, dọn phòng đến 23:00');
      expect(control(t, 'Phim').value).toBe('m4');
    });

    it('bấm vào suất mở chi tiết; Sửa suất mở form của suất đó, lưu thì PUT', async () => {
      const t = await setup();
      await t.boot();
      await t.press('b');
      expect([text(t.$('.cb-drawer__title')), text(t.$('.cb-dl dd:last-of-type'))]).toEqual(['Mùa Hè Ở Phố Cũ', 'Thường\u00a0chưa có giá']);
      await t.click('Sửa suất');
      expect([t.$('.cb-drawer'), text(t.$('.cb-dialog__title')), control(t, 'Giờ bắt đầu').value]).toEqual([null, 'Sửa suất', '18:30']);
      await t.click('Lưu nháp');
      // xem lại lịch rồi mới gửi
      await t.serve();
      const r = t.one(`${SHOWS}/b`);
      expect([r.request.method, r.request.body.prices]).toEqual(['PUT', {}]);
      r.flush(B);
      await t.settle();
      await t.serve();
      expect([t.$('.cb-dialog'), t.notices().map((n) => n[0])]).toEqual([null, ['success']]);
      t.ctrl.verify();
    });

    it('Mở bán từ chi tiết: chỉ mở đúng suất đó, xong thì đóng ngăn kéo', async () => {
      const t = await setup();
      await t.boot();
      await t.press('b');
      await t.click('Mở bán');
      const r = t.one(OPEN);
      expect([r.request.body, t.button('Mở bán')!.getAttribute('aria-busy')]).toEqual([{ ids: ['b'] }, 'true']);
      r.flush([{ id: 'b', ok: true, code: null }]);
      await t.settle();
      await t.serve({ [DAY]: [SOLD, A, C, ...on(B)] });
      expect([t.$('.cb-drawer'), t.notices()]).toEqual([null, [['success', 'Đã mở bán 1 suất. Khách thấy các suất này ngay trên trang bán vé.']]]);
    });

    it('hủy suất: đóng ngăn kéo, báo đã hủy, tải lại lịch', async () => {
      const t = await setup();
      await t.boot();
      await t.press('d');
      await t.click('Hủy suất');
      t.$$<HTMLButtonElement>('.cb-dialog__actions button')[1].click();
      await t.settle();
      t.one(`${SHOWS}/d/cancel`).flush({ ...SOLD, status: 'CANCELLED' });
      await t.settle();
      expect([t.$('.cb-drawer'), t.$('.cb-dialog'), t.notices()]).toEqual([null, null, [['success', 'Đã hủy suất 10:00 Bóng Đêm Thứ Bảy ở Phòng 2.']]]);
      await t.serve({ [DAY]: [A, B, C, { ...SOLD, status: 'CANCELLED' }] });
      expect(t.$$('.cb-tl__show--cancelled')).toHaveLength(1);
    });

    it('ngày đã qua: không tạo được suất, chi tiết không có nút Sửa', async () => {
      const t = await setup();
      const old = show('a', '16:15', 1, 4, { day: '2026-12-22' });
      await t.boot({ '2026-12-22': [old] }, '/lich-chieu?ngay=2026-12-22');
      expect([t.button('Tạo suất')!.disabled, t.$('.cb-tl__lane')!.title]).toEqual([true, '']);
      await laneAt(t, 2, '21:45');
      expect(t.$('.cb-dialog')).toBeNull();
      await t.press('a');
      expect(t.$$('.cb-drawer__foot button').map(text)).toEqual(['Hủy suất', 'Mở bán']);
    });
  });

  describe('qua 0 giờ', () => {
    const LATE = '2026-12-23T16:59:50Z';

    it('không có ?ngay= thì tự sang ngày mới', async () => {
      vi.setSystemTime(new Date(LATE));
      const { boot, beat, pending, dates, serve, $ } = await setup();
      await boot({}, '/lich-chieu');
      expect(text($('.cb-tl__now'))).toBe('23:59');
      await beat(30_000);
      expect(dates(pending())).toEqual([TODAY, EVE, DAY]);
      await beat();
      await serve({});
      expect(text($('.lc-date'))).toBe('Thứ Năm, 24/12/2026');
    });

    it('có ?ngay= thì giữ ngày đang xem, vạch giờ theo hôm nay mới', async () => {
      vi.setSystemTime(new Date(LATE));
      const { boot, beat, button, ctrl, $ } = await setup();
      await boot({}, `/lich-chieu?ngay=${TODAY}`);
      expect([$('.cb-tl__now') !== null, button('Sao chép từ ngày trước')!.disabled]).toEqual([true, false]);
      await beat(30_000);
      expect([text($('.lc-date')), $('.cb-tl__now'), button('Sao chép từ ngày trước')!.disabled]).toEqual(['Thứ Tư, 23/12/2026', null, true]);
      ctrl.verify();
    });
  });

  it('rời trang thì thôi hỏi', async () => {
    const { boot, goto, beat, ctrl } = await setup();
    await boot();
    await goto('/khac');
    expect(vi.getTimerCount()).toBe(0);
    await beat();
    ctrl.verify();
  });
});
