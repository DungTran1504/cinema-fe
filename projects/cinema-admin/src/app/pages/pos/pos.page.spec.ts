import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NavigationEnd, provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Availability, HoldResult, MovieView, OrderView, SeatMapSnapshot, SeatStateDto, ServerClock, serverTimeInterceptor, ShowtimeView, StaffUser, TenantInfo } from '@cinema/api-client';
import { WEB_SOCKET_FACTORY } from '@cinema/realtime';
import { SeatData, SeatMapComponent } from '@cinema/seat-map';
import { SessionStore } from '@cinema/staff';
import { AUTH, REFUSED, tokens } from '@cinema/staff/testing';
import { ToastService } from '@cinema/ui';
import { lockedInterceptor } from '../../core/locked.interceptor';
import { CINEMAS, CINEMAS_URL, TENANT, TENANT_URL } from '../../core/rap.fixture';
import { RapStore } from '../../core/rap.store';
import { PrintService } from '../../shared/print.service';
import { FakeResizeObserver } from '../../shared/resize-observer.fixture';
import { CounterCart } from './counter-cart';
import { PosPage } from './pos.page';

const ADMIN = '/api/v1/core/admin';
const B = '/api/v1/booking';
const HOLDS = `${B}/holds`;
const SELL = `${B}/counter/orders`;
const LOST = 'Chưa biết đơn đã ghi nhận hay chưa. Bấm Xác nhận lại để kiểm tra, đừng thu tiền lần hai.';
const LAPSED = 'Đã hết giờ giữ ghế, ghế chọn trước đó đã được nhả. Bạn chọn lại ghế nhé.';
const RELEASED = 'Ghế đang giữ ở suất trước đã được nhả. Bạn chọn lại ghế nhé.';
const NOT_SOLD = 'Đơn trước chưa được ghi nhận và ghế đã được nhả. Bạn chọn lại ghế, khách đã trả tiền thì đừng thu lần hai.';
const SAVED = 'cb-pos-hold';
const MINUTE = 60_000;

/** 19:12 T7 12/12/2026 giờ VN. */
const NOW = '2026-12-12T12:12:00Z';
const vn = (hm: string) => new Date(`2026-12-12T${hm}:00+07:00`).toISOString();
const later = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * MINUTE).toISOString();

const movie = (id: string, title: string, ageRating: string, durationMinutes = 128): MovieView => ({
  id, title, durationMinutes, ageRating, genres: [], language: null, description: null, director: null, castNames: null, posterUrl: null,
  releaseDate: null, status: 'NOW_SHOWING', version: 0,
});
const MOVIES = [movie('m1', 'Hành Tinh Cuối Cùng', 'T13'), movie('m2', 'Mùa Hè Ở Phố Cũ', 'P', 100), movie('m3', 'Bóng Đêm Thứ Bảy', 'T18')];

const show = (id: string, hm: string, movieId: string, roomName: string, p: Partial<ShowtimeView> = {}): ShowtimeView => ({
  id, cinemaId: 'c1', roomId: roomName, roomName, movieId, movieTitle: MOVIES.find((m) => m.id === movieId)!.title, startsAt: vn(hm),
  endsAt: later(vn(hm), 143), salesCloseAt: later(vn(hm), 15), format: '2D', language: 'SUB', status: 'ON_SALE',
  prices: { NORMAL: 75000, VIP: 95000, COUPLE: 180000 }, ...p,
});
/** Trả về không theo thứ tự giờ; s0 đang chiếu mà còn bán, cu đã đóng bán. */
const SHOWS = [
  show('s2', '19:45', 'm2', 'Phòng 1', { language: 'DUB' }),
  show('s1', '19:30', 'm1', 'Phòng 3'),
  show('cu', '16:00', 'm1', 'Phòng 3'),
  show('s0', '19:05', 'm3', 'Phòng 2'),
  show('s3', '21:45', 'm1', 'Phòng 5', { format: '3D' }),
];

const seat = (label: string, col: number, p: Partial<SeatStateDto> = {}): SeatStateDto => ({
  seatId: label.toLowerCase(), label, type: label[0] === 'G' ? 'VIP' : 'NORMAL', price: label[0] === 'G' ? 95000 : 75000, status: 'AVAILABLE', heldBy: null,
  row: label[0] === 'G' ? 1 : 0, col, span: 1, ...p,
});
/** 4 ghế trống, 1 đã bán, 1 khách online giữ, 1 không bán. */
const SEATS = [
  seat('F7', 0), seat('F8', 1, { status: 'SOLD' }), seat('F9', 2, { status: 'BLOCKED' }),
  seat('G8', 0), seat('G9', 1), seat('G10', 2), seat('G11', 3, { status: 'HELD', heldBy: 'ONLINE' }),
];
const snap = (showtimeId = 's1', seats = SEATS, p: Partial<SeatMapSnapshot> = {}): SeatMapSnapshot => ({
  showtimeId, version: 1, salesStatus: 'ON_SALE', salesCloseAt: null, startsAt: vn('19:30'), movieTitle: '', cinemaName: '', roomName: 'Phòng 3',
  rows: 2, cols: 4, rowLabels: ['F', 'G'], seats, ...p,
});
const AVAIL: Availability[] = [
  { showtimeId: 's0', available: 29, total: 120, sold: 88, held: 3 },
  { showtimeId: 's1', available: 100, total: 207, sold: 99, held: 8 },
  { showtimeId: 's2', available: 90, total: 90, sold: 0, held: 0 },
];
const hold = (seatIds: string[], p: Partial<HoldResult> = {}): HoldResult => ({
  holdId: 'h1', holdToken: null, expiresAt: later(NOW, 10), seatIds, status: 'ACTIVE', orderId: null, ...p,
});
const ORDER = {
  id: 'o1', code: '9PUUA8UA', status: 'PAID', cinemaId: 'c1', amount: 190000, paymentMethod: 'CASH',
  showtime: { id: 's1', movieTitle: 'Hành Tinh Cuối Cùng', cinemaName: 'Mây Xanh Quận 1', roomName: 'Phòng 3', startsAt: vn('19:30'), format: '2D', language: 'SUB', ageRating: 'T13', posterUrl: null },
  seats: [{ seatId: 'g9', label: 'G9', price: 95000, type: 'VIP' }, { seatId: 'g10', label: 'G10', price: 95000, type: 'VIP' }],
  tickets: [{ id: 't1', seatLabel: 'G9', status: 'VALID', qr: 'T.1', code: '9PUUA8UA-1' }, { id: 't2', seatLabel: 'G10', status: 'VALID', qr: 'T.2', code: '9PUUA8UA-2' }],
} as OrderView;

class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: { type: string; showtimeId?: string }[] = [];
  onopen?: () => void;
  onmessage?: (e: { data: string }) => void;
  onclose?: () => void;
  constructor() {
    FakeSocket.all.push(this);
  }
  static get last(): FakeSocket {
    return FakeSocket.all[FakeSocket.all.length - 1];
  }
  send(s: string) {
    this.sent.push(JSON.parse(s));
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  message(o: unknown) {
    this.onmessage?.({ data: JSON.stringify(o) });
  }
}

@Component({ template: '' })
class Blank {}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
/** "48% · 99/207 | 8 đang giữ" */
const occ = (row: Element) => [...row.querySelectorAll('.cb-occ__text > span')].map(text).join(' | ');
const offline = (r: TestRequest) => r.error(new ProgressEvent('error'));

/** Guard của trang /cham: chuyển trang treo tới khi `leave()`. */
let slow: Promise<boolean>;
let leave: () => void;

async function setup(user: Partial<StaffUser> = {}, cinemas = CINEMAS.slice(0, 1), tenant: TenantInfo = TENANT) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: 'quay', component: PosPage }, { path: 'cham', component: Blank, canActivate: [() => slow] }, { path: '**', component: Blank }],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([lockedInterceptor, serverTimeInterceptor])),
      provideHttpClientTesting(),
      { provide: WEB_SOCKET_FACTORY, useValue: () => new FakeSocket() },
    ],
  });
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const location = TestBed.inject(Location);
  router.setUpLocationChangeListener();
  const session = TestBed.inject(SessionStore);
  const rap = TestBed.inject(RapStore);
  const login = session.login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, user));
  await login;
  const load = rap.load();
  ctrl.expectOne(TENANT_URL).flush(tenant);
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
  const seatsUrl = (id: string) => `${B}/showtimes/${id}/seats`;
  const dayCalls = () => ctrl.match((r) => r.url === `${ADMIN}/showtimes`);
  const availCalls = () => ctrl.match((r) => r.url === `${B}/showtimes/availability`);
  /** `tomorrow`: từ 20:00 trang tải thêm ngày mai. */
  const flushDay = async (shows = SHOWS, tomorrow?: ShowtimeView[]) => {
    ctrl.match((r) => r.url === `${ADMIN}/movies`).forEach((r) => r.flush(MOVIES));
    const calls = dayCalls();
    expect(calls).toHaveLength(tomorrow ? 2 : 1);
    calls[0].flush(shows);
    calls[1]?.flush(tomorrow!);
    await settle();
    return calls[0].request.params;
  };
  const flushAvail = async (list = AVAIL) => {
    const calls = availCalls();
    expect(calls).toHaveLength(1);
    calls[0].flush(list);
    await settle();
    return calls[0].request.params.get('ids')!.split(',');
  };
  const flushSeats = async (id = 's1', s = snap(id)) => {
    ctrl.expectOne(seatsUrl(id)).flush(s);
    await settle();
  };
  const goto = async (url = '/quay') => {
    await harness.navigateByUrl(url);
    await settle();
  };
  /** Mở màn tới khi có đủ suất, số ghế và sơ đồ REST. */
  const boot = async (url = '/quay', id = 's1', shows = SHOWS) => {
    await goto(url);
    await flushDay(shows);
    await flushAvail();
    await flushSeats(id);
  };
  /** Snapshot qua WebSocket: từ đây sơ đồ đi theo realtime. */
  const goLive = async (id = 's1', seats = SEATS, version = 1) => {
    if (!FakeSocket.last.readyState) FakeSocket.last.open();
    FakeSocket.last.message({ type: 'snapshot', ...snap(id, seats), version });
    await settle();
  };
  const seatEl = (id: string) => $<HTMLButtonElement>(`button[data-seat="${id}"]`)!;
  /** Bấm ghế và server nhận. */
  const pick = async (id: string, held = [id]) => {
    seatEl(id).click();
    await settle();
    ctrl.expectOne((r) => r.method === 'POST' && r.url.startsWith(HOLDS)).flush(hold(held));
    await settle();
  };
  /** Bấm thu tiền rồi mất phản hồi. */
  const loseReply = async () => {
    const p = cart().confirm('CASH');
    await settle();
    offline(ctrl.expectOne(SELL));
    await p;
    await settle();
  };
  const page = () => harness.fixture.debugElement.query(By.directive(PosPage));
  const cart = () => page().injector.get(CounterCart);
  const map = () => harness.fixture.debugElement.query(By.directive(SeatMapComponent)).componentInstance as SeatMapComponent;
  const buttons = () => $$<HTMLButtonElement>('.pos-show');
  const times = () => buttons().map((b) => text(b.querySelector('.pos-show__time')));
  const pressed = () => buttons().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => text(b.querySelector('.pos-show__time')));
  const chooseShow = async (time: string) => {
    buttons().find((b) => text(b).includes(time))!.click();
    await settle();
  };
  const button = (name: string) => $$<HTMLButtonElement>('button').find((b) => (b.getAttribute('aria-label') ?? text(b)).startsWith(name));
  const search = async (q: string) => {
    const box = $<HTMLInputElement>('input[aria-label="Tìm suất chiếu"]')!;
    box.value = q;
    box.dispatchEvent(new Event('input'));
    await settle();
  };
  /** Như chuột thật: nhấn, focus, rồi click. */
  const mouse = async (el: HTMLElement) => {
    if (el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }))) el.focus();
    el.click();
    await settle();
  };
  /** Gõ phím ở chỗ đang focus. Trả về true nếu trang chặn hành động gốc của phím. */
  const key = async (k: string, init: KeyboardEventInit = {}) => {
    const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
    (document.activeElement ?? document.body).dispatchEvent(e);
    await settle();
    return e.defaultPrevented;
  };
  const money = () => $<HTMLInputElement>('.pos-cartbody input')!;
  const give = async (value: string) => {
    money().value = value;
    money().dispatchEvent(new Event('input'));
    await settle();
  };
  /** Chọn G9, G10 (190.000) bằng chuột. */
  const pickTwo = async () => {
    await pick('g9');
    seatEl('g10').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    seatEl('g10').focus();
    await pick('g10', ['g9', 'g10']);
  };
  /** Thu xong đơn G9, G10 (khách đưa 200.000), đã gửi lệnh in. */
  const sellTwo = async () => {
    await pickTwo();
    await give('200000');
    await key('Enter');
    const printed = print.mock.calls.length;
    ctrl.expectOne(SELL).flush(ORDER);
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(printed + 1));
    await settle();
  };
  /** Server trả lời bản lưu h1: đã thành đơn. */
  const flushSold = async (order = ORDER) => {
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold([], { status: 'CONVERTED', orderId: 'o1' }));
    await settle();
    ctrl.expectOne(`${B}/admin/orders/o1`).flush({ order });
    await settle();
  };
  const change = () => text($('.pos-change'));
  const sell = () => button('Xác nhận')!;
  const messages = () => TestBed.inject(ToastService).toasts().map((t) => t.message);
  const released = () => ctrl.match((r) => r.method === 'DELETE').map((r) => (r.flush(null), r.request.url));
  return {
    harness, ctrl, router, location, session, rap, root, $, $$, settle, seatsUrl, dayCalls, availCalls, flushDay, flushAvail, flushSeats, goto, boot, goLive,
    seatEl, pick, pickTwo, sellTwo, flushSold, mouse, key, money, give, change, sell, loseReply, cart, map, buttons, times, pressed, chooseShow, button, search, messages, released,
  };
}

type Page = Awaited<ReturnType<typeof setup>>;

/** F5: trang cũ mất ngay, không kịp dọn gì; bản lưu của tab còn nguyên. */
async function reload(...args: Parameters<typeof setup>): Promise<Page> {
  const kept = sessionStorage.getItem(SAVED);
  TestBed.resetTestingModule();
  if (kept) sessionStorage.setItem(SAVED, kept);
  else sessionStorage.removeItem(SAVED);
  FakeSocket.all = [];
  return setup(...args);
}
const saved = () => JSON.parse(sessionStorage.getItem(SAVED) ?? 'null') as { showtimeId: string; holdId: string } | null;

/** Giả cả nhịp hỏi. Angular và settle() vẫn dùng setTimeout thật. */
function fakeIntervals() {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(NOW));
}

/** Bản giả của window.print(). */
let print: ReturnType<typeof vi.fn>;
/** Còn gì của lần in trên trang. */
const leftovers = () => document.querySelectorAll('.print-area').length + [...document.querySelectorAll('style')].filter((s) => s.textContent?.includes('@page')).length;

let visibility: DocumentVisibilityState = 'visible';
const setVisibility = (v: DocumentVisibilityState) => {
  visibility = v;
  document.dispatchEvent(new Event('visibilitychange'));
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  FakeSocket.all = [];
  FakeResizeObserver.install();
  visibility = 'visible';
  print = vi.fn();
  vi.stubGlobal('print', print);
  slow = new Promise((r) => (leave = () => r(true)));
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'visibilityState');
  document.documentElement.removeAttribute('style');
});

describe('PosPage: suất hôm nay', () => {
  it('danh sách suất', async () => {
    const { $, $$, buttons, goto, flushDay, flushAvail } = await setup();
    await goto();
    expect($('.pos-left .cb-skel')).not.toBeNull();
    const params = await flushDay();
    expect([params.get('cinemaId'), params.get('date')]).toEqual(['c1', '2026-12-12']);
    // chỉ hỏi số ghế các suất còn bán
    expect((await flushAvail()).sort()).toEqual(['s0', 's1', 's2', 's3']);
    expect(text($('.pos-left .ad-micro'))).toBe('Hôm nay · sắp chiếu trước');
    expect(buttons().map((b) => [text(b.querySelector('.pos-show__time')), text(b.querySelector('.pos-show__title')), text(b.querySelector('.pos-show__meta'))])).toEqual([
      ['19:05', 'Bóng Đêm Thứ Bảy', 'T18 Phòng 2 · đã chiếu 7 phút'],
      ['19:30', 'Hành Tinh Cuối Cùng', 'T13 Phòng 3 · sau 18 phút'],
      ['19:45', 'Mùa Hè Ở Phố Cũ', 'P Phòng 1 · 2D'],
      ['21:45', 'Hành Tinh Cuối Cùng', 'T13 Phòng 5 · 3D'],
    ]);
    expect(buttons().map((b) => b.classList.contains('pos-show--soon'))).toEqual([false, true, false, false]);
    expect(occ(buttons()[1])).toBe('48% · 99/207 | 8 đang giữ');
    expect(occ(buttons()[2])).toBe('0% · 0/90');
    // server chưa có số của suất này: không hiện 0%
    expect(buttons()[3].querySelector('.cb-occ')).toBeNull();
    // tuổi trong nút không phải điều khiển lồng nhau
    expect($$('.pos-show [role="button"], .pos-show [tabindex], .pos-show button')).toEqual([]);
  });

  it('mặc định chọn suất sắp chiếu', async () => {
    const { ctrl, location, pressed, goto, flushDay, flushSeats, $ } = await setup();
    await goto();
    await flushDay();
    expect(pressed()).toEqual(['19:30']);
    expect(location.path()).toBe('/quay?suat=s1');
    ctrl.expectNone((r) => r.url.startsWith(HOLDS));
    await flushSeats('s1');
    expect($('.pos-map .cb-seatmap')).not.toBeNull();
  });

  it('không còn suất chưa chiếu thì chọn suất đầu còn bán', async () => {
    const { pressed, goto, flushDay } = await setup();
    await goto();
    await flushDay([show('s0', '19:05', 'm3', 'Phòng 2'), show('a', '19:00', 'm1', 'Phòng 3')]);
    expect(pressed()).toEqual(['19:00']);
  });

  it('theo ?suat=', async () => {
    const { ctrl, location, pressed, goto, flushDay, seatsUrl } = await setup();
    await goto('/quay?suat=s3');
    await flushDay();
    expect(pressed()).toEqual(['21:45']);
    expect(location.path()).toBe('/quay?suat=s3');
    ctrl.expectOne(seatsUrl('s3'));
    ctrl.expectNone(seatsUrl('s1'));
  });

  it('suat đã đóng bán thì về mặc định', async () => {
    const { location, pressed, goto, flushDay } = await setup();
    await goto('/quay?suat=cu');
    await flushDay();
    expect(pressed()).toEqual(['19:30']);
    expect(location.path()).toBe('/quay?suat=s1');
  });

  it('tìm suất: không đổi suất đang chọn', async () => {
    const { $, times, pressed, search, boot } = await setup();
    await boot();
    await search('mua he');
    expect(times()).toEqual(['19:45']);
    expect(pressed()).toEqual([]);
    expect(text($('h1'))).toBe('Hành Tinh Cuối Cùng');
    await search('khong co');
    expect(times()).toEqual([]);
    expect(text($('.pos-left'))).toContain('Không có suất nào khớp');
    await search('');
    expect(pressed()).toEqual(['19:30']);
  });

  it('không còn suất đang bán', async () => {
    const { ctrl, $, goto, flushDay, location } = await setup();
    await goto();
    await flushDay([show('cu', '16:00', 'm1', 'Phòng 3')]);
    expect(text($('.pos-left'))).toContain('Hôm nay không còn suất đang bán');
    expect($('.cb-skel')).toBeNull();
    expect(location.path()).toBe('/quay');
    expect(FakeSocket.all).toHaveLength(0);
    ctrl.expectNone((r) => r.url === `${B}/showtimes/availability`);
  });

  it('mất mạng khi tải suất', async () => {
    const { ctrl, $, button, pressed, settle, goto, flushDay } = await setup();
    await goto();
    offline(ctrl.expectOne(`${ADMIN}/movies`));
    await settle();
    expect(text($('.pos-left [role="alert"]'))).toContain('Mất kết nối mạng');
    ctrl.match(() => true);
    button('Thử lại')!.click();
    await settle();
    expect($('.pos-left [role="alert"]')).toBeNull();
    await flushDay();
    expect(pressed()).toEqual(['19:30']);
  });

  it('suất của cụm cũ về muộn thì bỏ', async () => {
    const { ctrl, dayCalls, $, times, settle, goto } = await setup({}, CINEMAS);
    await goto();
    const old = dayCalls();
    const sel = $<HTMLSelectElement>('select')!;
    sel.value = 'c2';
    sel.dispatchEvent(new Event('change'));
    await settle();
    ctrl.match((r) => r.url === `${ADMIN}/movies`).forEach((r) => r.flush(MOVIES));
    const now = dayCalls();
    expect(now.map((r) => r.request.params.get('cinemaId'))).toEqual(['c2']);
    now[0].flush([show('t1', '20:00', 'm1', 'Phòng 1', { cinemaId: 'c2' })]);
    await settle();
    old.forEach((r) => r.flush(SHOWS));
    await settle();
    expect(times()).toEqual(['20:00']);
  });
});

describe('PosPage: nhịp hỏi', () => {
  it('tab ẩn thì ngừng hỏi availability', async () => {
    fakeIntervals();
    const { availCalls, buttons, settle, boot, flushAvail } = await setup();
    await boot();
    expect(availCalls()).toHaveLength(0);
    vi.advanceTimersByTime(15_000);
    await flushAvail([{ showtimeId: 's2', available: 60, total: 90, sold: 30, held: 0 }]);
    expect(occ(buttons()[2])).toBe('33% · 30/90');
    setVisibility('hidden');
    vi.advanceTimersByTime(60_000);
    await settle();
    expect(availCalls()).toHaveLength(0);
    setVisibility('visible');
    await settle();
    expect(availCalls()).toHaveLength(1);
  });

  it('số ghế về muộn không đè số mới hơn', async () => {
    fakeIntervals();
    const { availCalls, buttons, settle, boot } = await setup();
    await boot();
    const of = (sold: number) => [{ showtimeId: 's2', available: 90 - sold, total: 90, sold, held: 0 }];
    vi.advanceTimersByTime(15_000);
    const [slow] = availCalls();
    vi.advanceTimersByTime(15_000);
    const [fast] = availCalls();
    fast.flush(of(20));
    slow.flush(of(10));
    await settle();
    expect(occ(buttons()[2])).toBe('22% · 20/90');
  });

  it('hỏi số ghế bị lỗi thì giữ số cũ', async () => {
    fakeIntervals();
    const { availCalls, buttons, messages, settle, boot } = await setup();
    await boot();
    vi.advanceTimersByTime(15_000);
    offline(availCalls()[0]);
    await settle();
    expect(occ(buttons()[0])).toBe('73% · 88/120 | 3 đang giữ');
    expect(messages()).toEqual([]);
  });

  it('danh sách tải lại định kỳ, lỗi thì giữ danh sách cũ', async () => {
    fakeIntervals();
    const { ctrl, dayCalls, $, times, settle, boot, flushDay } = await setup();
    await boot();
    vi.advanceTimersByTime(5 * MINUTE);
    await settle();
    ctrl.match((r) => r.url === `${ADMIN}/movies`);
    offline(dayCalls()[0]);
    await settle();
    expect(times()).toEqual(['19:05', '19:30', '19:45', '21:45']);
    expect($('.pos-left [role="alert"]')).toBeNull();
    vi.advanceTimersByTime(5 * MINUTE);
    await settle();
    await flushDay([...SHOWS, show('moi', '20:30', 'm2', 'Phòng 1')]);
    expect(times()).toContain('20:30');
  });

  it('rời trang: dừng nhịp hỏi, đóng socket, nhả lượt giữ', async () => {
    fakeIntervals();
    const before = vi.getTimerCount();
    const { ctrl, router, boot, goLive, pick, settle, released } = await setup();
    await boot();
    await goLive();
    await pick('g9');
    expect(vi.getTimerCount()).toBeGreaterThan(before);
    await router.navigateByUrl('/soat-ve');
    await settle();
    expect(released()).toEqual([`${HOLDS}/h1`]);
    expect(vi.getTimerCount()).toBe(before);
    expect(FakeSocket.last.readyState).toBe(3);
    ctrl.match(() => true);
    vi.advanceTimersByTime(10 * MINUTE);
    setVisibility('hidden');
    setVisibility('visible');
    ctrl.expectNone(() => true);
    expect(sessionStorage.getItem(SAVED)).toBeNull();
  });
});

describe('PosPage: giờ server', () => {
  it('đồng hồ và phút còn lại theo giờ server, giờ VN', async () => {
    fakeIntervals();
    // máy chạy nhanh 20 phút
    vi.setSystemTime(new Date(later(NOW, 20)));
    const { $, buttons, settle, goto, flushDay } = await setup();
    TestBed.inject(ServerClock).observe('Sat, 12 Dec 2026 12:12:00 GMT');
    await goto();
    await flushDay();
    expect(text($('.pos-top .ad-num'))).toBe('19:12 · T7 · 12/12');
    expect(text(buttons()[1])).toContain('sau 18 phút');
    vi.advanceTimersByTime(2 * MINUTE);
    await settle();
    expect(text($('.pos-top .ad-num'))).toBe('19:14 · T7 · 12/12');
    expect(text(buttons()[1])).toContain('sau 16 phút');
  });

  it('qua nửa đêm giờ VN thì đổi ngày, tải suất của ngày mới', async () => {
    fakeIntervals();
    vi.setSystemTime(new Date('2026-12-12T16:58:00Z')); // 23:58
    const { ctrl, dayCalls, $, settle, goto, flushDay } = await setup();
    await goto();
    await flushDay([], []);
    expect(text($('.pos-top .ad-num'))).toBe('23:58 · T7 · 12/12');
    vi.advanceTimersByTime(5 * MINUTE);
    await settle();
    expect(text($('.pos-top .ad-num'))).toBe('00:03 · CN · 13/12');
    expect(dayCalls().map((r) => r.request.params.get('date')).sort()).toEqual(['2026-12-12', '2026-12-13']);
    ctrl.match(() => true);
  });
});

describe('PosPage: đầu trang', () => {
  it('thu ngân: rạp, cụm, tên, vai trò; không có nút Soát vé', async () => {
    const { $, button, goto } = await setup({ name: 'Ngọc Anh' });
    await goto();
    expect(text($('.pos-top .cb-logo__name'))).toBe('Rạp Mây XanhMây Xanh Quận 1');
    expect(text($('.pos-top .ad-avatar'))).toBe('NA');
    expect(text($('.pos-top .pos-user__name'))).toBe('Ngọc AnhThu ngân');
    expect($('.pos-top a[aria-label="Soát vé"]')).toBeNull();
    expect($('.pos-top a[aria-label="Về trang quản trị"]')).toBeNull();
    expect(button('Đăng xuất')).toBeDefined();
    // data-theme khai lại --brand, che màu rạp đặt ở <html>
    expect($('[data-theme]')).toBeNull();
  });

  it('quản lý và chủ rạp có nút Soát vé', async () => {
    const manager = await setup({ roles: ['CINEMA_MANAGER'] });
    await manager.goto();
    expect(manager.$('.pos-top a[aria-label="Soát vé"]')!.getAttribute('href')).toBe('/soat-ve');
    expect(text(manager.$('.pos-user__name'))).toContain('Quản lý cụm');
    TestBed.resetTestingModule();
    const owner = await setup({ roles: ['TENANT_OWNER'] });
    await owner.goto();
    expect(owner.$('.pos-top a[aria-label="Soát vé"]')).not.toBeNull();
    expect(text(owner.$('.pos-user__name'))).toContain('Chủ rạp');
  });

  it('chủ rạp, quản lý có link về trang quản trị; còn ghế trong giỏ thì nhả như khi rời trang', async () => {
    for (const roles of [['TENANT_OWNER'], ['CINEMA_MANAGER', 'CASHIER']] as StaffUser['roles'][]) {
      const { ctrl, $, button, router, boot, pick, settle, released } = await setup({ roles });
      await boot();
      await pick('g9');
      const link = $<HTMLAnchorElement>('.pos-top a.ad-iconbtn[aria-label="Về trang quản trị"]')!;
      expect(link.getAttribute('href')).toBe('/tong-quan');
      expect(button('Đăng xuất')).toBeDefined();
      link.click();
      await settle();
      expect(router.url).toBe('/tong-quan');
      expect(released()).toEqual([`${HOLDS}/h1`]);
      expect(sessionStorage.getItem(SAVED)).toBeNull();
      ctrl.match(() => true);
      TestBed.resetTestingModule();
    }
  });

  it('sang Đơn hàng rồi quay lại: ghế trong giỏ còn, không nhả', async () => {
    const { ctrl, $, $$, router, boot, pick, settle, goto, flushDay, released } = await setup();
    await boot();
    await pick('g9');
    const link = $<HTMLAnchorElement>('.pos-top a[aria-label="Đơn hàng"]')!;
    expect([link.getAttribute('href'), link.querySelector('svg.cb-icon') !== null]).toEqual(['/don-hang', true]);
    link.click();
    await settle();
    expect([router.url, released()]).toEqual(['/don-hang', []]);
    expect(JSON.parse(sessionStorage.getItem(SAVED)!)).toEqual({ showtimeId: 's1', holdId: 'h1' });
    ctrl.match(() => true);
    await goto('/quay');
    await flushDay();
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold(['g9']));
    await settle();
    ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(snap('s1'));
    await settle();
    expect($$('.pos-line__seat').map(text)).toEqual(['G9']);
    ctrl.expectNone((r) => r.method === 'DELETE');
  });

  it('có lối Đổi mật khẩu, nhớ địa chỉ đang mở; còn ghế trong giỏ thì nhả như khi sang màn khác', async () => {
    const { ctrl, $, router, boot, pick, settle, released } = await setup();
    await boot();
    await pick('g9');
    const link = $<HTMLAnchorElement>('.pos-top a[aria-label="Đổi mật khẩu"]')!;
    expect([link.getAttribute('href'), link.querySelector('svg.cb-icon') !== null]).toEqual(['/doi-mat-khau?tiep=%2Fquay%3Fsuat%3Ds1', true]);
    link.click();
    await settle();
    expect(router.url).toBe('/doi-mat-khau?tiep=%2Fquay%3Fsuat%3Ds1');
    expect(released()).toEqual([`${HOLDS}/h1`]);
    ctrl.match(() => true);
  });

  it('một cụm không có ô chọn cụm', async () => {
    const { $, goto } = await setup();
    await goto();
    expect($('select')).toBeNull();
  });

  it('nhiều cụm đổi được cụm', async () => {
    const { $, $$, ctrl, times, location, rap, settle, boot, pick, released, flushDay } = await setup({}, CINEMAS);
    await boot();
    await pick('g9');
    const sel = $<HTMLSelectElement>('select[aria-label="Cụm rạp"]')!;
    expect($$<HTMLOptionElement>('option').map((o) => [text(o), o.selected])).toEqual([['Mây Xanh Quận 1', true], ['Mây Xanh Thủ Đức', false]]);
    sel.value = 'c2';
    sel.dispatchEvent(new Event('change'));
    await settle();
    expect(released()).toEqual([`${HOLDS}/h1`]);
    expect(rap.cinema()?.id).toBe('c2');
    // suất của cụm cũ không còn trên màn trong lúc tải
    expect(times()).toEqual([]);
    expect($('.pos-map .cb-seatmap')).toBeNull();
    const params = await flushDay([show('t1', '20:00', 'm1', 'Phòng 1', { cinemaId: 'c2' })]);
    expect(params.get('cinemaId')).toBe('c2');
    expect(times()).toEqual(['20:00']);
    expect(location.path()).toBe('/quay?suat=t1');
    ctrl.match(() => true);
  });

  it('đăng xuất: nhả ghế trước khi bỏ phiên', async () => {
    const { ctrl, router, session, button, settle, boot, pick } = await setup();
    await boot();
    await pick('g9');
    button('Đăng xuất')!.click();
    await settle();
    expect(session.state()).toBe('in');
    ctrl.expectOne((r) => r.method === 'DELETE' && r.url === `${HOLDS}/h1`).flush(null);
    await settle();
    ctrl.expectOne(`${AUTH}/logout`);
    expect(session.state()).toBe('out');
    expect(router.url).toBe('/dang-nhap');
  });
});

describe('PosPage: sơ đồ và giỏ', () => {
  it('đầu suất', async () => {
    const { $, boot } = await setup();
    await boot();
    expect(text($('.pos-showhead h1'))).toBe('Hành Tinh Cuối Cùng');
    expect(text($('.pos-showhead .ad-cap'))).toBe('Phòng 3 · 19:30 – 21:38 · 2D Phụ đề');
    expect($('.pos-showhead .cb-rating--lg')).not.toBeNull();
    expect($('.cb-seatmap__grid')!.getAttribute('aria-label')).toBe('Sơ đồ ghế Phòng 3, suất 19:30');
    expect(text($('.pos-legends'))).toContain('VIP · 95.000\u00a0₫');
    expect(text($('.pos-legends'))).toContain('Quầy khác giữ');
  });

  it('chọn ghế hiện trong giỏ', async () => {
    const { ctrl, $, button, settle, boot, seatEl, pick, released } = await setup();
    await boot();
    expect(text($('.pos-carthead h2'))).toBe('Chưa có ghế');
    expect(text($('.pos-cartbody'))).toContain('Bấm ghế trên sơ đồ, hoặc kéo chuột để chọn nhiều ghế liền nhau.');
    expect(button('Bỏ chọn tất cả')!.disabled).toBe(true);
    seatEl('g9').click();
    await settle();
    const create = ctrl.expectOne(HOLDS);
    expect(create.request.body).toEqual({ showtimeId: 's1', seatIds: ['g9'], holdId: expect.any(String) });
    create.flush(hold(['g9']));
    await settle();
    expect(text($('.pos-carthead h2'))).toBe('1 ghế đã chọn');
    expect(text($('.pos-line__seat'))).toBe('G9');
    expect(text($('.pos-line__type'))).toBe('VIP');
    expect(text($('.pos-line__price'))).toBe('95.000\u00a0₫');
    expect(text($('.cb-timer [role="timer"]'))).toBe('10:00');
    await pick('f7', ['g9', 'f7']);
    expect(text($('.pos-lines'))).toMatch(/^F7 ?Thường ?75\.000\u00a0₫ ?G9/);
    expect(text($('.pos-total b'))).toBe('170.000\u00a0₫');
    button('Bỏ ghế F7')!.click();
    await settle();
    ctrl.expectOne(`${HOLDS}/h1/seats/f7`).flush(hold(['g9']));
    button('Bỏ ghế G9')!.click();
    await settle();
    expect(released()).toEqual([`${HOLDS}/h1`]);
    await settle();
    expect(text($('.pos-carthead h2'))).toBe('Chưa có ghế');
    expect($('.cb-timer')).toBeNull();
  });

  it('kéo vùng: một lời gọi; quá 20 ghế thì báo', async () => {
    const { ctrl, map, messages, settle, boot } = await setup();
    await boot();
    expect(map().maxSeats()).toBe(20);
    map().selectMany.emit(['g8', 'g9', 'g10'].map((id) => ({ id, label: id.toUpperCase() }) as SeatData));
    await settle();
    expect(ctrl.expectOne(HOLDS).request.body).toEqual({ showtimeId: 's1', seatIds: ['g8', 'g9', 'g10'], holdId: expect.any(String) });
    map().limit.emit(undefined);
    expect(messages()).toEqual(['Bạn chỉ chọn được tối đa 20 ghế mỗi lượt']);
  });

  it('bỏ chọn tất cả', async () => {
    const { $, button, settle, boot, pick, released } = await setup();
    await boot();
    await pick('g9');
    button('Bỏ chọn tất cả')!.click();
    await settle();
    expect(released()).toEqual([`${HOLDS}/h1`]);
    expect(text($('.pos-carthead h2'))).toBe('Chưa có ghế');
  });

  it('REST trước, WebSocket sau', async () => {
    const { seatEl, boot, goLive } = await setup();
    await boot();
    expect(seatEl('g9').classList).toContain('cb-seat--available');
    await goLive('s1', [seat('G9', 1, { status: 'SOLD' })]);
    expect(seatEl('g9').classList).toContain('cb-seat--sold');
  });

  it('ân hạn 5 giây', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date(NOW));
    const { $, boot } = await setup();
    await boot();
    expect($('.cb-live-banner')).toBeNull();
    await vi.advanceTimersByTimeAsync(5100);
    expect(text($('.cb-live-banner'))).toContain('Đang kết nối lại');
  });

  it('nối lại thì báo một lần', async () => {
    const { messages, settle, boot, goLive } = await setup();
    await boot();
    await goLive();
    FakeSocket.last.message({ type: 'reconnect' });
    await settle();
    expect(messages()).toEqual([]);
    await goLive('s1', SEATS, 2);
    await goLive('s1', SEATS, 3);
    expect(messages()).toEqual(['Đã cập nhật sơ đồ ghế']);
  });

  it('suất đang chọn: lấp đầy và số ghế còn theo sơ đồ sống', async () => {
    fakeIntervals();
    const { $, buttons, boot, goLive, pick, flushAvail } = await setup();
    const bar = () => occ(buttons()[1]);
    await boot();
    await goLive();
    // 6 ghế bán được (bỏ ghế không bán): 1 đã bán, 1 online giữ
    expect(bar()).toBe('17% · 1/6 | 1 đang giữ');
    expect(text($('.pos-hint .ad-num'))).toBe('Còn 4 / 6 ghế');
    await pick('g9');
    expect(bar()).toBe('17% · 1/6 | 2 đang giữ');
    expect(text($('.pos-hint .ad-num'))).toBe('Còn 3 / 6 ghế');
    // số hỏi định kỳ của suất này không đè lên
    vi.advanceTimersByTime(15_000);
    await flushAvail();
    expect(bar()).toBe('17% · 1/6 | 2 đang giữ');
  });

  it('khôi phục giỏ trước khi có sơ đồ thì chưa tính lấp đầy theo ghế trong giỏ', async () => {
    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's1', holdId: 'h1' }));
    const { ctrl, $, buttons, settle, goto, flushDay, flushAvail, flushSeats } = await setup();
    await goto('/quay?suat=s1');
    await flushDay();
    await flushAvail();
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold(['g9', 'g10']));
    await settle();
    expect(occ(buttons()[1])).toBe('48% · 99/207 | 8 đang giữ');
    await flushSeats();
    expect(text($('.pos-carthead h2'))).toBe('2 ghế đã chọn');
    expect($('.cb-timer')).not.toBeNull();
  });

  it('ghế 409 trống lại khi realtime báo', async () => {
    const { ctrl, seatEl, messages, settle, boot, goLive } = await setup();
    await boot();
    await goLive();
    seatEl('g9').click();
    await settle();
    ctrl.expectOne(HOLDS).flush({ code: 'SEAT_UNAVAILABLE', message: '', details: { seatIds: ['g9'] } }, { status: 409, statusText: 'x' });
    await settle();
    expect(messages()).toEqual(['Ghế G9 vừa có người khác chọn']);
    // xin lại snapshot
    expect(FakeSocket.last.sent.filter((m) => m.type === 'subscribe')).toHaveLength(2);
    expect(seatEl('g9').classList).toContain('cb-seat--held');
    const delta = async (version: number, status: string, heldBy: string | null) => {
      FakeSocket.last.message({ type: 'delta', showtimeId: 's1', version, changes: [{ seatId: 'g9', status, heldBy }] });
      await settle();
    };
    await delta(2, 'HELD', 'COUNTER');
    expect(seatEl('g9').getAttribute('aria-label')).toContain('quầy khác đang giữ');
    await delta(3, 'AVAILABLE', null);
    expect(seatEl('g9').classList).toContain('cb-seat--available');
  });

  it('hết giờ', async () => {
    const { $, button, cart, settle, boot, pick, released } = await setup();
    await boot();
    await pick('g9');
    cart().expire();
    await settle();
    expect(text($('.cb-dialog__title'))).toBe('Hết thời gian giữ ghế');
    expect(text($('.cb-dialog__desc'))).toBe('Ghế bạn chọn đã được nhả. Bạn chọn lại ghế nhé.');
    expect($('.cb-dialog [aria-label="Đóng"]')).toBeNull();
    button('Chọn lại')!.click();
    await settle();
    released();
    await settle();
    expect($('.cb-dialog')).toBeNull();
    expect(text($('.pos-carthead h2'))).toBe('Chưa có ghế');
  });

  it('lỗi tải sơ đồ: báo ở cột giữa, Thử lại', async () => {
    const { ctrl, $, button, seatsUrl, settle, goto, flushDay, flushSeats } = await setup();
    await goto();
    await flushDay();
    expect($('.pos-map .cb-skel')).not.toBeNull();
    ctrl.expectOne(seatsUrl('s1')).flush({}, { status: 500, statusText: 'x' });
    await settle();
    expect(text($('.pos-map [role="alert"]'))).toContain('Không tải được dữ liệu');
    button('Thử lại')!.click();
    await settle();
    await flushSeats();
    expect($('.pos-map .cb-seatmap')).not.toBeNull();
  });

  it('sơ đồ cao theo khung, tối thiểu 320', async () => {
    const { $, settle, boot } = await setup();
    await boot();
    const height = () => $('.cb-seatmap__viewport')!.style.height;
    FakeResizeObserver.resize($('.pos-map')!, 540.4);
    await settle();
    expect(height()).toBe('512px');
    FakeResizeObserver.resize($('.pos-map')!, 300);
    await settle();
    expect(height()).toBe('320px');
  });
});

describe('PosPage: đổi suất', () => {
  it('đổi suất nhả lượt giữ', async () => {
    const { ctrl, $, location, pressed, settle, boot, goLive, pick, chooseShow, released, flushSeats, seatsUrl } = await setup();
    await boot();
    await goLive();
    await pick('g9');
    await chooseShow('19:45');
    expect(released()).toEqual([`${HOLDS}/h1`]);
    await settle();
    expect(pressed()).toEqual(['19:45']);
    expect(location.path()).toBe('/quay?suat=s2');
    expect(text($('h1'))).toBe('Mùa Hè Ở Phố Cũ');
    expect(text($('.pos-carthead h2'))).toBe('Chưa có ghế');
    expect($('.pos-map .cb-seatmap')).toBeNull();
    await flushSeats('s2');
    expect($('.pos-map .cb-seatmap')).not.toBeNull();
    // bấm lại suất đang mở thì không tải lại, không nhả
    await pick('g8');
    await chooseShow('19:45');
    ctrl.expectNone(seatsUrl('s2'));
    ctrl.expectNone((r) => r.method === 'DELETE');
  });

  it('sơ đồ của suất cũ về muộn thì bỏ', async () => {
    const { ctrl, $, seatEl, seatsUrl, settle, goto, flushDay, chooseShow, flushSeats } = await setup();
    await goto();
    await flushDay();
    const old = ctrl.expectOne(seatsUrl('s1'));
    await chooseShow('19:45');
    old.flush(snap('s1'));
    await settle();
    expect($('.pos-map .cb-seatmap')).toBeNull();
    await flushSeats('s2', snap('s2', [seat('G9', 1, { status: 'SOLD' })]));
    expect(seatEl('g9').classList).toContain('cb-seat--sold');
    expect(seatEl('g8')).toBeNull();
  });

  it('chưa rõ kết quả thì không đổi suất', async () => {
    const { ctrl, $, location, pressed, rap, session, button, settle, boot, pick, loseReply, chooseShow, messages } = await setup({}, CINEMAS);
    await boot();
    await pick('g9');
    await loseReply();
    await chooseShow('19:45');
    expect([pressed(), location.path()]).toEqual([['19:30'], '/quay?suat=s1']);
    const sel = $<HTMLSelectElement>('select')!;
    sel.value = 'c2';
    sel.dispatchEvent(new Event('change'));
    await settle();
    expect([rap.cinema()?.id, sel.value]).toEqual(['c1', 'c1']);
    button('Đăng xuất')!.click();
    await settle();
    expect(session.state()).toBe('in');
    expect(messages()).toEqual([LOST, LOST, LOST]);
    expect(button('Bỏ ghế G9')!.disabled).toBe(true);
    expect(button('Bỏ chọn tất cả')!.disabled).toBe(true);
    ctrl.expectNone((r) => r.method === 'DELETE');
    expect(text($('.pos-line__seat'))).toBe('G9');
  });

  it('đang thu tiền thì không đổi suất', async () => {
    const { ctrl, pressed, cart, settle, boot, pick, chooseShow, messages } = await setup();
    await boot();
    await pick('g9');
    void cart().confirm('CASH');
    await settle();
    await chooseShow('19:45');
    expect(pressed()).toEqual(['19:30']);
    expect(messages()).toEqual(['Đang thu tiền, bạn chờ một chút nhé.']);
    ctrl.expectOne(SELL).flush(ORDER);
    await settle();
    await chooseShow('19:45');
    expect(pressed()).toEqual(['19:45']);
  });

  it('Quay lại, Tiến của trình duyệt đổi suất', async () => {
    const { ctrl, router, location, $, pressed, settle, boot, pick, released, seatsUrl } = await setup();
    await boot();
    await router.navigateByUrl('/quay?suat=s3');
    await settle();
    expect(pressed()).toEqual(['21:45']);
    ctrl.expectOne(seatsUrl('s3')).flush(snap('s3'));
    await settle();
    await pick('g9');
    location.back();
    await settle();
    expect([pressed(), location.path()]).toEqual([['19:30'], '/quay?suat=s1']);
    expect(released()).toEqual([`${HOLDS}/h1`]);
    ctrl.expectOne(seatsUrl('s1'));
    location.forward();
    await settle();
    expect([pressed(), location.path()]).toEqual([['21:45'], '/quay?suat=s3']);
    expect(text($('h1'))).toBe('Hành Tinh Cuối Cùng');
  });

  it('Quay lại khi giỏ đang khoá: ở nguyên suất, trả địa chỉ về', async () => {
    const { ctrl, router, location, $, pressed, settle, boot, pick, loseReply, messages, seatsUrl } = await setup();
    await boot();
    await router.navigateByUrl('/quay?suat=s2');
    await settle();
    await router.navigateByUrl('/quay?suat=s3');
    await settle();
    ctrl.expectOne(seatsUrl('s3')).flush(snap('s3'));
    await settle();
    await pick('g9');
    await loseReply();
    for (let n = 1; n <= 2; n++) {
      location.back();
      await settle();
      expect([pressed(), location.path()]).toEqual([['21:45'], '/quay?suat=s3']);
      expect(messages()).toEqual(Array(n).fill(LOST));
    }
    expect(text($('.pos-line__seat'))).toBe('G9');
    ctrl.expectNone(seatsUrl('s1'));
  });

  it('địa chỉ mất ?suat= hoặc trỏ tới suất không bán: ở nguyên suất', async () => {
    const { ctrl, router, location, pressed, settle, boot, pick, messages } = await setup();
    await boot();
    await pick('g9');
    for (const url of ['/quay', '/quay?suat=cu', '/quay?suat=khong-co']) {
      await router.navigateByUrl(url);
      await settle();
      expect([pressed(), location.path()]).toEqual([['19:30'], '/quay?suat=s1']);
    }
    ctrl.expectNone((r) => r.method === 'DELETE');
    expect(messages()).toEqual([]);
  });

  it('bấm nhanh hai suất: địa chỉ và suất khớp lần bấm sau', async () => {
    const { buttons, location, pressed, settle, boot } = await setup();
    await boot();
    buttons()[2].click();
    buttons()[3].click();
    await settle();
    expect([pressed(), location.path()]).toEqual([['21:45'], '/quay?suat=s3']);
    buttons()[2].click();
    buttons()[3].click();
    await settle();
    expect([pressed(), location.path()]).toEqual([['21:45'], '/quay?suat=s3']);
  });

  it('bấm suất khác đúng lúc địa chỉ của lần bấm trước vừa ghi xong', async () => {
    const { buttons, router, location, pressed, settle, boot } = await setup();
    await boot();
    const sub = router.events.subscribe((e) => {
      if (!(e instanceof NavigationEnd)) return;
      sub.unsubscribe();
      buttons()[3].click();
    });
    buttons()[2].click();
    await settle();
    expect([pressed(), location.path()]).toEqual([['21:45'], '/quay?suat=s3']);
    expect(FakeSocket.all).toHaveLength(3); // s1, s2, s3: không mở lại suất nào
  });

  it('đổi suất trên màn không thêm bước vào lịch sử trình duyệt', async () => {
    const { ctrl, router, location, settle, boot, chooseShow } = await setup();
    await router.navigateByUrl('/truoc');
    await boot();
    await chooseShow('19:45');
    await chooseShow('21:45');
    location.back();
    await settle();
    expect(location.path()).toBe('/truoc');
    ctrl.match(() => true);
  });

  it('danh sách về lúc đang rời trang: không cướp lượt chuyển trang', async () => {
    const { ctrl, router, dayCalls, settle, goto } = await setup();
    await goto();
    const nav = router.navigateByUrl('/cham');
    ctrl.expectOne(`${ADMIN}/movies`).flush(MOVIES);
    dayCalls()[0].flush(SHOWS);
    // không dùng settle(): lượt chuyển trang đang treo
    await vi.waitFor(() => expect(FakeSocket.all).toHaveLength(1));
    leave();
    expect(await nav).toBe(true);
    await settle();
    expect(router.url).toBe('/cham');
    ctrl.match(() => true);
  });

  it('suất vừa đóng bán: giỏ còn ghế thì giữ, bỏ hết ghế mới sang suất khác', async () => {
    fakeIntervals();
    const { ctrl, $, button, location, times, pressed, settle, boot, goLive, pick, released, messages, flushDay } = await setup();
    await boot();
    await goLive();
    await pick('g9', ['g9']);
    // 19:47: s0 và s1 đã đóng bán; danh sách mới không còn s1
    vi.setSystemTime(new Date(later(NOW, 35)));
    vi.advanceTimersByTime(5 * MINUTE);
    await settle();
    await flushDay(SHOWS.filter((s) => s.id !== 's1'));
    expect(times()).toEqual(['19:30', '19:45', '21:45']);
    expect([pressed(), location.path()]).toEqual([['19:30'], '/quay?suat=s1']);
    expect(text($('.pos-line__seat'))).toBe('G9');
    ctrl.expectNone((r) => r.method === 'DELETE');
    ctrl.match(() => true);
    await settle();
    (button('Chọn lại') ?? button('Bỏ chọn tất cả'))!.click();
    await settle();
    released();
    await settle();
    expect(times()).toEqual(['19:45', '21:45']);
    expect([pressed(), location.path()]).toEqual([['21:45'], '/quay?suat=s3']);
    expect(messages()).toEqual(['Suất 19:30 đã ngừng bán']);
  });

  it('suất đóng bán khi giỏ trống thì sang suất kế', async () => {
    fakeIntervals();
    const { location, pressed, settle, boot, messages } = await setup();
    await boot();
    vi.setSystemTime(new Date(later(NOW, 33)));
    vi.advanceTimersByTime(1000);
    await settle();
    expect([pressed(), location.path()]).toEqual([['21:45'], '/quay?suat=s3']);
    expect(messages()).toEqual(['Suất 19:30 đã ngừng bán']);
  });

  it('server báo suất ngừng bán thì tải lại danh sách', async () => {
    const { ctrl, pressed, settle, boot, flushDay, messages } = await setup();
    await boot();
    ctrl.expectNone(`${ADMIN}/movies`);
    FakeSocket.last.open();
    FakeSocket.last.message({ type: 'snapshot', ...snap('s1', SEATS, { salesStatus: 'CANCELLED' }) });
    await settle();
    await flushDay(SHOWS.map((s) => (s.id === 's1' ? { ...s, status: 'CANCELLED' } : s)));
    expect(pressed()).toEqual(['19:45']);
    expect(messages()).toEqual(['Suất 19:30 đã ngừng bán']);
  });
});

describe('PosPage: thu tiền', () => {
  it('tiền mặt đủ', async () => {
    const { $, $$, button, boot, pickTwo, mouse, money, change, sell } = await setup();
    await boot();
    expect(sell().disabled).toBe(true);
    expect($('.pos-pay')).toBeNull();
    await pickTwo();
    expect($$('.pos-pay button').map((b) => [text(b), b.getAttribute('aria-pressed')])).toEqual([['Tiền mặt', 'true'], ['Thẻ tại quầy', 'false']]);
    // không điền sẵn tiền khách đưa
    expect(money().value).toBe('');
    expect(money().inputMode).toBe('numeric');
    expect(text($('.pos-cartbody label'))).toBe('Khách đưa');
    expect($$('.pos-quick button').map((b) => text(b))).toEqual(['100.000', '200.000', '500.000', 'Đủ tiền']);
    expect(change()).toBe('Còn thiếu190.000\u00a0₫');
    expect(sell().disabled).toBe(true);
    await mouse(button('200.000')!);
    expect(money().value).toBe('200.000');
    expect(change()).toBe('Tiền thối10.000\u00a0₫');
    expect(sell().disabled).toBe(false);
    await mouse(button('100.000')!);
    expect(change()).toBe('Còn thiếu90.000\u00a0₫');
    expect($('.pos-change')!.classList).toContain('pos-change--short');
    expect(sell().disabled).toBe(true);
    expect(button('100.000')!.getAttribute('aria-pressed')).toBe('true');
    await mouse(button('Đủ tiền')!);
    expect([money().value, change()]).toEqual(['190.000', 'Tiền thối0\u00a0₫']);
    expect($$('.pos-quick [aria-pressed="true"]').map((b) => text(b))).toEqual(['Đủ tiền']);
  });

  it('gõ tiền khách đưa: thêm dấu chấm, bỏ chữ lạ, giữ chỗ con trỏ', async () => {
    const { boot, pickTwo, money, give, change } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    expect([money().value, change()]).toEqual(['200.000', 'Tiền thối10.000\u00a0₫']);
    // gõ thêm chữ: số không đổi, chữ vẫn phải mất
    await give('200.000a');
    expect(money().value).toBe('200.000');
    const type = async (value: string, caret: number) => {
      money().value = value;
      money().setSelectionRange(caret, caret);
      money().dispatchEvent(new Event('input'));
      return [money().value, money().selectionStart];
    };
    // chèn 5 sau số 2: 2|00.000 → 25|00.000
    expect(await type('2500.000', 2)).toEqual(['2.500.000', 3]);
    // xoá dấu chấm: con trỏ nhảy qua dấu, lần xoá sau mới mất số
    expect(await type('2500.000', 1)).toEqual(['2.500.000', 1]);
    await give('');
    expect([money().value, change()]).toEqual(['', 'Còn thiếu190.000\u00a0₫']);
  });

  it('đổi ghế sau khi đã gõ tiền: tính lại tiền thối và nút xác nhận', async () => {
    const { ctrl, button, settle, boot, pick, pickTwo, give, change, sell } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    expect(sell().disabled).toBe(false);
    await pick('f7', ['g9', 'g10', 'f7']);
    expect(change()).toBe('Còn thiếu65.000\u00a0₫');
    expect(sell().disabled).toBe(true);
    button('Bỏ ghế G9')!.click();
    await settle();
    // chưa cần server trả lời
    expect(change()).toBe('Tiền thối30.000\u00a0₫');
    expect(sell().disabled).toBe(false);
    ctrl.expectOne(`${HOLDS}/h1/seats/g9`).flush(hold(['g10', 'f7']));
  });

  it('Enter xác nhận', async () => {
    const printed = vi.spyOn(PrintService.prototype, 'print').mockResolvedValue();
    const { ctrl, $, button, settle, boot, pickTwo, mouse, key } = await setup();
    await boot();
    await pickTwo();
    await mouse(button('200.000')!);
    expect(await key('Enter')).toBe(true);
    const req = ctrl.expectOne(SELL);
    expect(req.request.body).toEqual({ holdId: 'h1', paymentMethod: 'CASH' });
    expect(printed).not.toHaveBeenCalled();
    req.flush(ORDER);
    await settle();
    expect(text($('.pos-carthead'))).toBe('Đơn 9PUUA8UAĐã thanh toán · Tiền mặt');
    expect(text($('.pos-done'))).toBe('Tiền thối cho khách10.000\u00a0₫Khách đưa 200.000\u00a0₫ · Tổng 190.000\u00a0₫');
    expect(text($('.pos-cartbody'))).toContain('Đã gửi 2 vé tới máy in');
    expect($('.pos-lines')).toBeNull();
    await vi.waitFor(() => expect(printed).toHaveBeenCalledTimes(1));
    expect(printed.mock.calls[0][0]).toEqual([
      {
        cinema: 'Rạp Mây Xanh', cluster: 'Mây Xanh Quận 1', address: null, movie: 'Hành Tinh Cuối Cùng', rating: 'T13', format: '2D · Phụ đề', room: 'Phòng 3',
        seats: ['G9'], date: 'T7 · 12/12/2026', time: '19:30', total: 95000, code: '9PUUA8UA-1', qrValue: 'T.1', printedAt: '19:12',
      },
      expect.objectContaining({ seats: ['G10'], code: '9PUUA8UA-2', qrValue: 'T.2' }),
    ]);
  });

  it('màn đã thanh toán lên hình trước rồi mới in; xem trước hai vé đầu', async () => {
    const { ctrl, $, $$, settle, boot, pickTwo, give, sell } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    sell().click();
    await settle();
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((fn) => frames.push(fn));
    const third = { id: 't3', seatLabel: 'G8', status: 'VALID', qr: 'T.3', code: '9PUUA8UA-3' };
    ctrl.expectOne(SELL).flush({ ...ORDER, tickets: [...ORDER.tickets, third] });
    await settle();
    expect(text($('.pos-done__change'))).toBe('10.000\u00a0₫');
    // trình duyệt chưa vẽ khung hình nào
    expect(print).not.toHaveBeenCalled();
    frames.forEach((fn) => fn(0));
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(document.querySelectorAll('body > .print-area cb-ticket-print')).toHaveLength(3);
    expect($$('.pos-paper .cb-ticket__code').map(text)).toEqual(['9PUUA8UA-1', '9PUUA8UA-2']);
    expect($('.pos-paper')!.getAttribute('aria-label')).toBe('Xem trước vé in');
    window.dispatchEvent(new Event('afterprint'));
    expect(leftovers()).toBe(0);
  });

  it('thẻ', async () => {
    const { ctrl, $, button, settle, boot, pickTwo, mouse, key, sell } = await setup();
    await boot();
    await pickTwo();
    await mouse(button('Thẻ tại quầy')!);
    expect($('.pos-cartbody input')).toBeNull();
    expect($('.pos-quick')).toBeNull();
    expect(text($('.pos-cartbody .ad-banner--info'))).toBe('Khách quẹt hoặc chạm thẻ trên máy POS. Khi máy báo thành công, bấm Xác nhận để in vé.');
    expect(sell().disabled).toBe(false);
    await key('Enter');
    const req = ctrl.expectOne(SELL);
    expect(req.request.body).toEqual({ holdId: 'h1', paymentMethod: 'CARD' });
    req.flush({ ...ORDER, paymentMethod: 'CARD' });
    await settle();
    expect(text($('.pos-carthead h2'))).toBe('Đã thanh toán · Thẻ tại quầy');
    expect(text($('.pos-done'))).toBe('Đã thu bằng thẻ190.000\u00a0₫2 ghế · G9, G10');
  });

  it('đơn mới', async () => {
    const { ctrl, $, $$, button, location, pressed, settle, boot, pick, pickTwo, mouse, give, key, money } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await mouse(button('Thẻ tại quầy')!);
    await key('Enter');
    ctrl.expectOne(SELL).flush({ ...ORDER, paymentMethod: 'CARD' });
    await vi.waitFor(() => expect(print).toHaveBeenCalled());
    // Enter hoặc bấm đúp ngay lúc màn vừa đổi: chưa mở đơn mới
    await key('Enter');
    button('Đơn mới')!.click();
    await settle();
    expect($('.pos-done')).not.toBeNull();
    vi.setSystemTime(new Date(Date.parse(NOW) + 700));
    // giữ phím
    expect(await key('Enter', { repeat: true })).toBe(true);
    expect($('.pos-done')).not.toBeNull();
    await key('Enter');
    expect($('.pos-done')).toBeNull();
    expect(text($('.pos-carthead h2'))).toBe('Chưa có ghế');
    expect([pressed(), location.path()]).toEqual([['19:30'], '/quay?suat=s1']);
    await pick('g8');
    expect($$('.pos-pay [aria-pressed="true"]').map((b) => text(b))).toEqual(['Tiền mặt']);
    expect(money().value).toBe('');
    ctrl.expectNone(SELL);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('Enter hai lần, bấm nút cùng lúc với Enter: thu một lần', async () => {
    const { ctrl, $, settle, boot, pickTwo, give, sell } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    const enter = () => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const nut = sell();
    enter();
    enter();
    nut.click();
    await settle();
    enter();
    nut.click();
    await settle();
    ctrl.expectOne(SELL).flush(ORDER);
    await vi.waitFor(() => expect(print).toHaveBeenCalled());
    enter();
    await settle();
    ctrl.expectNone(SELL);
    expect($('.pos-done')).not.toBeNull();
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('Enter lúc bộ gõ đang soạn chữ thì không thu tiền', async () => {
    const { ctrl, boot, pickTwo, give, money, key } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    money().focus();
    expect(await key('Enter', { isComposing: true })).toBe(false);
    // Safari: Enter chốt chữ không có isComposing mà mang mã 229
    expect(await key('Enter', { keyCode: 229 })).toBe(false);
    ctrl.expectNone(SELL);
    await key('Enter');
    ctrl.expectOne(SELL);
  });

  it('đi bằng mũi tên rồi Enter thì để ghế nhận phím; bấm chuột lại thì Enter là xác nhận', async () => {
    const { ctrl, button, boot, pickTwo, mouse, key } = await setup();
    await boot();
    await pickTwo();
    await mouse(button('200.000')!);
    // trang không được chặn pointerdown, nếu chặn thì bấm chuột hết focus được
    expect(document.activeElement).toBe(button('200.000'));
    await key('Tab');
    expect(await key('Enter')).toBe(false);
    ctrl.expectNone(SELL);
    await mouse(button('200.000')!);
    expect(await key('Enter')).toBe(true);
    ctrl.expectOne(SELL);
  });

  it('ghế vừa mất lúc thu: không báo đã thanh toán, không in, giữ tiền khách đưa', async () => {
    const { ctrl, $, settle, boot, pick, pickTwo, give, key, money, messages, released } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await key('Enter');
    ctrl.expectOne(SELL).flush({ code: 'SEAT_UNAVAILABLE', message: 'Ghế không còn giữ được', details: {} }, { status: 409, statusText: 'x' });
    await settle();
    released();
    await settle();
    expect(messages()).toEqual(['Ghế không còn giữ được']);
    expect($('.pos-done')).toBeNull();
    await new Promise((r) => setTimeout(r, 50));
    expect(print).not.toHaveBeenCalled();
    await pick('g8');
    expect(money().value).toBe('200.000');
  });

  it('mất phản hồi', async () => {
    const { ctrl, $, $$, button, settle, boot, pickTwo, give, key, money, sell } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await key('Enter');
    // đang thu: khoá cách trả và tiền khách đưa
    const locked = () => [money().readOnly, ...$$<HTMLButtonElement>('.pos-pay button, .pos-quick button, .pos-x').map((b) => b.disabled)];
    expect(new Set(locked())).toEqual(new Set([true]));
    await key('Escape');
    expect(money().value).toBe('200.000');
    offline(ctrl.expectOne(SELL));
    await settle();
    expect(text($('.pos-cartbody .ad-banner--danger[role="alert"]'))).toBe(LOST);
    expect(new Set(locked())).toEqual(new Set([true]));
    expect(button('Bỏ chọn tất cả')!.disabled).toBe(true);
    expect(sell().disabled).toBe(false);
    await key('Escape');
    ctrl.expectNone(() => true);
    expect(money().value).toBe('200.000');
    await key('Enter');
    const again = ctrl.expectOne(SELL);
    expect(again.request.body).toEqual({ holdId: 'h1', paymentMethod: 'CASH' });
    again.flush(ORDER);
    await settle();
    expect($('.pos-cartbody [role="alert"]')).toBeNull();
    expect(text($('.pos-done__change'))).toBe('10.000\u00a0₫');
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
  });

  it('in lỗi: vẫn ở màn đã thanh toán, In lại in được; bấm đúp chỉ in một lần', async () => {
    print.mockImplementationOnce(() => {
      throw new Error('bị chặn');
    });
    const { ctrl, $, button, settle, boot, pickTwo, give, key } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await key('Enter');
    ctrl.expectOne(SELL).flush(ORDER);
    await vi.waitFor(() => expect(text($('.pos-cartbody [role="alert"]'))).toBe('Chưa in được vé. Bạn bấm In lại nhé.'));
    expect(text($('.pos-done__change'))).toBe('10.000\u00a0₫');
    expect(text($('.pos-cartbody'))).not.toContain('Đã gửi');
    const again = button('In lại')!;
    again.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await settle();
    again.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
    await settle();
    expect(print).toHaveBeenCalledTimes(2);
    expect(document.querySelectorAll('body > .print-area cb-ticket-print')).toHaveLength(2);
    expect($('.pos-cartbody [role="alert"]')).toBeNull();
    expect(text($('.pos-cartbody'))).toContain('Đã gửi 2 vé tới máy in');
    expect(text($('.pos-done__change'))).toBe('10.000\u00a0₫');
  });

  it('hộp thoại in mở lâu rồi mới đóng: Enter ngay sau đó chưa mở đơn mới', async () => {
    let close!: () => void;
    vi.spyOn(PrintService.prototype, 'print').mockImplementation(() => new Promise<void>((done) => (close = done)));
    const { ctrl, $, settle, boot, pickTwo, give, key } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await key('Enter');
    ctrl.expectOne(SELL).flush(ORDER);
    await vi.waitFor(() => expect(close).toBeDefined());
    vi.setSystemTime(new Date(Date.parse(NOW) + 5000));
    close();
    await settle();
    await key('Enter');
    expect(text($('.pos-done__change'))).toBe('10.000\u00a0₫');
    vi.setSystemTime(new Date(Date.parse(NOW) + 5600));
    await key('Enter');
    expect($('.pos-done')).toBeNull();
  });

  it('chọn ghế mới ngay trên màn đã thanh toán: đơn mới, không còn tiền của khách trước', async () => {
    const { ctrl, $, boot, pick, pickTwo, give, key, money, sell } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await key('Enter');
    ctrl.expectOne(SELL).flush(ORDER);
    await vi.waitFor(() => expect(print).toHaveBeenCalled());
    await pick('g8');
    expect($('.pos-done')).toBeNull();
    expect(money().value).toBe('');
    expect(sell().disabled).toBe(true);
  });

  it('bỏ chọn tất cả, đổi suất: không còn tiền của khách trước', async () => {
    const { ctrl, settle, boot, pick, pickTwo, give, key, money, released, chooseShow, flushSeats } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await key('Escape');
    released();
    await settle();
    await pick('g8');
    expect(money().value).toBe('');
    await give('500000');
    await chooseShow('19:45');
    released();
    await flushSeats('s2');
    await pick('g8');
    expect(money().value).toBe('');
    ctrl.match(() => true);
  });
});

describe('PosPage: phím tắt', () => {
  const box = ($: (s: string) => HTMLElement | null) => $('input[aria-label="Tìm suất chiếu"]') as HTMLInputElement;

  it('F2 focus ô tìm', async () => {
    const { $, search, boot, key } = await setup();
    await boot();
    await search('hanh');
    expect(await key('F2')).toBe(true);
    expect(document.activeElement).toBe(box($));
    expect([box($).selectionStart, box($).selectionEnd]).toEqual([0, 4]);
  });

  it('Enter trong ô tìm chọn suất đầu', async () => {
    const { ctrl, pressed, search, boot, key } = await setup();
    await boot();
    await key('F2');
    await search('19:4');
    expect(await key('Enter')).toBe(true);
    await search('');
    expect(pressed()).toEqual(['19:45']);
    // không có suất nào khớp
    await search('khong co');
    await key('Enter');
    await search('');
    expect(pressed()).toEqual(['19:45']);
    ctrl.match(() => true);
  });

  it('Esc xoá chữ tìm trước, rồi mới bỏ ghế', async () => {
    const { ctrl, $, search, settle, boot, pick, key, released } = await setup();
    await boot();
    await pick('g9');
    await key('F2');
    await search('mua');
    await key('Escape');
    expect(box($).value).toBe('');
    // giữ phím không bỏ ghế
    await key('Escape', { repeat: true });
    ctrl.expectNone((r) => r.method === 'DELETE');
    await key('Escape');
    expect(released()).toEqual([`${HOLDS}/h1`]);
    await settle();
    expect(text($('.pos-carthead h2'))).toBe('Chưa có ghế');
  });

  it('Esc đóng chú giải tuổi, không bỏ ghế', async () => {
    const { ctrl, $, boot, pick, mouse, key, released } = await setup();
    await boot();
    await pick('g9');
    await mouse($('.pos-showhead .cb-rating')!);
    expect($('.pos-showhead .cb-rating')!.hasAttribute('data-open')).toBe(true);
    await key('Escape');
    expect($('.pos-showhead .cb-rating')!.hasAttribute('data-open')).toBe(false);
    ctrl.expectNone((r) => r.method === 'DELETE');
    await key('Escape');
    expect(released()).toHaveLength(1);
  });

  it('Esc ở màn đã thanh toán không làm gì', async () => {
    const { ctrl, $, search, boot, pickTwo, give, key } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await key('Enter');
    ctrl.expectOne(SELL).flush(ORDER);
    await vi.waitFor(() => expect($('.pos-done')).not.toBeNull());
    await search('mua');
    await key('Escape');
    expect($('.pos-done')).not.toBeNull();
    expect(box($).value).toBe('mua');
  });

  it('hộp thoại đang mở thì phím để hộp thoại nhận', async () => {
    const { ctrl, $, button, cart, settle, boot, pickTwo, give, key } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    cart().expire();
    await settle();
    expect(document.activeElement).toBe(button('Chọn lại'));
    expect(await key('F2')).toBe(false);
    await key('Escape');
    expect(await key('Enter')).toBe(false);
    expect(document.activeElement).toBe(button('Chọn lại'));
    expect($('.cb-dialog')).not.toBeNull();
    ctrl.expectNone(() => true);
  });

  it('phiên hết hạn đang chờ đăng nhập lại thì không thu tiền', async () => {
    const { ctrl, session, settle, boot, pickTwo, give, key } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    const refresh = session.refresh().catch(() => undefined);
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).flush(...REFUSED);
    await refresh;
    expect(await key('Enter')).toBe(false);
    ctrl.expectNone(SELL);
  });

  it('phím kèm Ctrl, Alt, Cmd là của trình duyệt', async () => {
    const { ctrl, boot, pickTwo, give, key } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    for (const mod of ['ctrlKey', 'altKey', 'metaKey']) expect(await key('Enter', { [mod]: true })).toBe(false);
    ctrl.expectNone(SELL);
    await key('Enter');
    ctrl.expectOne(SELL);
  });

  it('rời trang thì phím tắt không còn tác dụng', async () => {
    const { ctrl, router, settle, boot, pickTwo, give, key } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await router.navigateByUrl('/soat-ve');
    await settle();
    ctrl.match(() => true);
    expect(await key('F2')).toBe(false);
    expect(await key('Enter')).toBe(false);
    await key('Escape');
    ctrl.expectNone(() => true);
  });

  it('rời trang lúc đang chờ thu: đơn về sau thì không in, bản lưu còn để lần sau thấy đơn', async () => {
    const { ctrl, router, settle, boot, pickTwo, give, key } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await key('Enter');
    const req = ctrl.expectOne(SELL);
    await router.navigateByUrl('/soat-ve');
    await settle();
    req.flush(ORDER);
    await new Promise((r) => setTimeout(r, 80));
    expect(print).not.toHaveBeenCalled();
    expect(leftovers()).toBe(0);
    expect(JSON.parse(sessionStorage.getItem(SAVED)!)).toEqual({ showtimeId: 's1', holdId: 'h1' });
  });

  it('rời trang ngay sau khi thu hoặc lúc đang in: không in nữa, gỡ vé in và khổ giấy', async () => {
    const { ctrl, router, button, settle, boot, goto, pickTwo, give, key, flushDay, flushSeats, flushSold } = await setup();
    await boot();
    await pickTwo();
    await give('200000');
    await key('Enter');
    const req = ctrl.expectOne(SELL);
    req.flush(ORDER);
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(leftovers()).toBe(2);
    await router.navigateByUrl('/soat-ve');
    await settle();
    expect(leftovers()).toBe(0);
    // lần này rời trước khi kịp in
    ctrl.match(() => true);
    await goto('/quay?suat=s1');
    await flushDay();
    await flushSold();
    ctrl.match((r) => r.url === `${B}/showtimes/availability`);
    await flushSeats();
    await pickTwo();
    await give('200000');
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((fn) => setTimeout(() => fn(0), 60) as unknown as number);
    await key('Enter');
    ctrl.expectOne(SELL).flush(ORDER);
    await settle();
    expect(button('In lại')).toBeDefined();
    await router.navigateByUrl('/soat-ve');
    await new Promise((r) => setTimeout(r, 120));
    expect(print).toHaveBeenCalledTimes(1);
    expect(leftovers()).toBe(0);
  });
});

describe('PosPage: rạp bị khóa', () => {
  const LOCKED = { ...TENANT, onlineSalesEnabled: false, locked: true };
  const STRIP = 'Rạp đang bị khóa. Bạn vẫn xem được dữ liệu, soát vé và hoàn tiền cho khách; bán vé và sửa dữ liệu thì chưa được. Liên hệ chủ nền tảng để mở lại.';
  const STRIP_HELD = STRIP.replace('chưa được.', 'chưa được. Ghế đang giữ vẫn thu tiền và in vé được.');
  const REFUSAL = 'Rạp đang bị khóa nên chưa làm được việc này. Bạn liên hệ chủ nền tảng nhé.';
  const refuse = (r: TestRequest) => r.flush({ code: 'TENANT_LOCKED', message: REFUSAL, details: {} }, { status: 409, statusText: 'x' });
  const strip = (t: Page) => text(t.$('.pos > app-locked-banner .ad-banner--danger'));

  it('mở quầy lúc đã khóa: dải nằm dưới thanh trên, danh sách suất và sơ đồ vẫn xem được', async () => {
    const t = await setup({}, undefined, LOCKED);
    await t.boot();
    expect([strip(t), t.$('.pos-top')!.nextElementSibling!.tagName]).toEqual([STRIP, 'APP-LOCKED-BANNER']);
    expect([t.times().length, !!t.$('.pos-map .cb-seatmap')]).toEqual([4, true]);
  });

  it('không khóa thì không có dải', async () => {
    const t = await setup();
    await t.boot();
    expect(strip(t)).toBe('');
  });

  it('khóa lúc quầy đang mở: ghế bấm trả về trống, có lý do, dải hiện; mở khóa thì dải tự mất trong 60 giây và bán lại được', async () => {
    fakeIntervals();
    const t = await setup();
    await t.boot();
    t.seatEl('g9').click();
    await t.settle();
    refuse(t.ctrl.expectOne(HOLDS));
    await t.settle();
    t.ctrl.expectOne(TENANT_URL).flush(LOCKED);
    await t.settle();
    expect([strip(t), t.messages(), text(t.$('.pos-carthead h2')), t.cart().taken().size]).toEqual([STRIP, [REFUSAL], 'Chưa có ghế', 0]);
    vi.advanceTimersByTime(MINUTE);
    t.ctrl.expectOne(TENANT_URL).flush(TENANT);
    await t.settle();
    expect(strip(t)).toBe('');
    await t.pick('g9');
    expect(text(t.$('.pos-carthead h2'))).toBe('1 ghế đã chọn');
  });

  it('khóa lúc đang cầm tiền của khách: ghế thêm bị từ chối, giỏ cũ thu tiền và in vé như thường', async () => {
    const t = await setup();
    await t.boot();
    await t.pickTwo();
    await t.give('200000');
    t.seatEl('g8').click();
    await t.settle();
    refuse(t.ctrl.expectOne(`${HOLDS}/h1/seats`));
    await t.settle();
    t.ctrl.expectOne(TENANT_URL).flush(LOCKED);
    await t.settle();
    expect([strip(t), text(t.$('.pos-carthead h2')), t.money().value, t.sell().disabled, t.released()]).toEqual([STRIP_HELD, '2 ghế đã chọn', '200.000', false, []]);
    t.sell().click();
    await t.settle();
    t.ctrl.expectOne(SELL).flush(ORDER);
    await vi.waitFor(() => expect(print).toHaveBeenCalled());
    await t.settle();
    // bán xong thì giỏ trống
    expect([text(t.$('.pos-cart')).includes('Đã thanh toán · Tiền mặt'), strip(t)]).toEqual([true, STRIP]);
  });

  it('hết giờ giữ ghế: dải thôi nói thu tiền được', async () => {
    const t = await setup({}, undefined, LOCKED);
    await t.boot();
    await t.pickTwo();
    expect(strip(t)).toBe(STRIP_HELD);
    t.cart().expire();
    await t.settle();
    expect(strip(t)).toBe(STRIP);
  });

  it('đã khóa mà bấm ghế khi giỏ trống: chưa giữ được ghế nào nên dải không nói thu tiền được', async () => {
    const t = await setup({}, undefined, LOCKED);
    await t.boot();
    t.seatEl('g9').click();
    await t.settle();
    expect([text(t.$('.pos-carthead h2')), strip(t)]).toEqual(['1 ghế đã chọn', STRIP]);
    refuse(t.ctrl.expectOne(HOLDS));
    await t.settle();
    expect([text(t.$('.pos-carthead h2')), strip(t)]).toEqual(['Chưa có ghế', STRIP]);
  });

  it('khóa lúc chưa rõ đã thu tiền: vẫn dặn đừng thu lần hai, vẫn bấm lại được, không nhả ghế', async () => {
    const t = await setup();
    await t.boot();
    await t.pickTwo();
    await t.give('200000');
    t.sell().click();
    await t.settle();
    offline(t.ctrl.expectOne(SELL));
    await t.settle();
    const p = t.rap.refreshTenant();
    t.ctrl.expectOne(TENANT_URL).flush(LOCKED);
    await p;
    await t.settle();
    expect([strip(t), text(t.$('.pos-cartbody [role="alert"]')), t.sell().disabled, t.released()]).toEqual([STRIP, LOST, false, []]);
    t.sell().click();
    await t.settle();
    t.ctrl.expectOne(SELL).flush(ORDER);
    await t.settle();
    expect(text(t.$('.pos-cart'))).toContain('Đã thanh toán · Tiền mặt');
  });
});

describe('PosPage: tải lại trang, hết phiên', () => {
  it('đơn đã thu tiền tìm thấy khi mở lại: hiện màn đã thanh toán, không tự in', async () => {
    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's1', holdId: 'h1' }));
    const { ctrl, $, button, settle, goto, flushDay, flushSeats, pick } = await setup();
    await goto('/quay?suat=s1');
    await flushDay();
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold([], { status: 'CONVERTED', orderId: 'o1' }));
    await settle();
    ctrl.expectOne(`${B}/admin/orders/o1`).flush({ order: ORDER });
    await settle();
    await flushSeats();
    expect(text($('.pos-carthead'))).toBe('Đơn 9PUUA8UAĐã thanh toán · Tiền mặt');
    // không biết khách đã đưa bao nhiêu
    expect(text($('.pos-done'))).toBe('Đã thanh toán190.000\u00a0₫2 ghế · G9, G10');
    expect(text($('.pos-cartbody'))).not.toContain('Đã gửi');
    expect(text($('.pos-cartbody .ad-banner'))).toBe('Vé của đơn này chưa in lại. Bấm In lại nếu khách chưa có vé.');
    await new Promise((r) => setTimeout(r, 50));
    expect(print).not.toHaveBeenCalled();
    button('In lại')!.click();
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    await settle();
    expect(document.querySelectorAll('body > .print-area cb-ticket-print')).toHaveLength(2);
    expect(text($('.pos-cartbody'))).toContain('Đã gửi 2 vé tới máy in');
    await pick('g8');
    expect($('.pos-done')).toBeNull();
    expect(text($('.pos-carthead h2'))).toBe('1 ghế đã chọn');
  });

  it('đơn đã thu rồi bị hủy: quầy về Đơn mới, không hiện như vừa bán, không in vé', async () => {
    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's1', holdId: 'h1' }));
    const { ctrl, $, button, settle, goto, flushDay, flushSeats } = await setup();
    await goto('/quay?suat=s1');
    await flushDay();
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold([], { status: 'CONVERTED', orderId: 'o1' }));
    await settle();
    ctrl.expectOne(`${B}/admin/orders/o1`).flush({ order: { ...ORDER, status: 'REFUNDED' } });
    await settle();
    await flushSeats();
    expect([$('.pos-done'), button('In lại'), text($('.pos-carthead'))]).toEqual([null, undefined, 'Đơn mớiChưa có ghế']);
    expect(TestBed.inject(ToastService).toasts().map((t) => t.message)).toEqual([
      'Đơn 9PUUA8UA đã bị hủy, vé không còn hiệu lực. Bạn xem ở Đơn hàng trước khi trả hay thu thêm tiền nhé.',
    ]);
    await new Promise((r) => setTimeout(r, 50));
    expect(print).not.toHaveBeenCalled();
  });

  it('đơn đã thu tìm thấy muộn, lúc chọn ghế tiếp', async () => {
    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's1', holdId: 'h1' }));
    const { ctrl, $, seatEl, settle, goto, flushDay, flushSeats } = await setup();
    await goto('/quay?suat=s1');
    await flushDay();
    offline(ctrl.expectOne(`${HOLDS}/h1`));
    await settle();
    await flushSeats();
    expect($('.pos-done')).toBeNull();
    seatEl('g8').click();
    await settle();
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold([], { status: 'CONVERTED', orderId: 'o1' }));
    await settle();
    ctrl.expectOne(`${B}/admin/orders/o1`).flush({ order: ORDER });
    await settle();
    expect(text($('.pos-carthead'))).toContain('Đơn 9PUUA8UAĐã thanh toán');
    ctrl.expectNone(HOLDS);
    await new Promise((r) => setTimeout(r, 50));
    expect(print).not.toHaveBeenCalled();
  });

  it('hết phiên rồi sang Đăng nhập: giữ bản lưu lượt giữ', async () => {
    const { ctrl, router, session, settle, boot, pick } = await setup();
    await boot();
    await pick('g9');
    const refresh = session.refresh().catch(() => undefined);
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).flush(...REFUSED);
    await refresh;
    expect(session.state()).toBe('expired');
    await router.navigateByUrl('/dang-nhap');
    await settle();
    ctrl.expectNone((r) => r.method === 'DELETE');
    expect(JSON.parse(sessionStorage.getItem(SAVED)!)).toEqual({ showtimeId: 's1', holdId: 'h1' });
  });
});

describe('PosPage: đơn vừa thu còn tới khi sang khách khác', () => {
  it.each([
    ['in được', () => undefined],
    ['lệnh in lỗi', () => print.mockImplementationOnce(() => { throw new Error('bị chặn'); })],
  ])('tải lại trang ở màn đã thanh toán (%s): còn đơn, không tự in, In lại in đúng vé', async (_name, arrange) => {
    arrange();
    const old = await setup();
    await old.boot();
    await old.sellTwo();
    print.mockClear();
    const { ctrl, $, button, goto, flushDay, flushSeats, flushSold } = await reload();
    await goto('/quay?suat=s1');
    await flushDay();
    await flushSold();
    await flushSeats();
    expect(text($('.pos-carthead'))).toBe('Đơn 9PUUA8UAĐã thanh toán · Tiền mặt');
    expect(text($('.pos-cartbody .ad-banner'))).toBe('Vé của đơn này chưa in lại. Bấm In lại nếu khách chưa có vé.');
    await new Promise((r) => setTimeout(r, 50));
    expect(print).not.toHaveBeenCalled();
    button('In lại')!.click();
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect([...document.querySelectorAll('body > .print-area .cb-ticket__code')].map(text)).toEqual(['9PUUA8UA-1', '9PUUA8UA-2']);
    ctrl.expectNone(SELL);
  });

  it('sang Soát vé rồi quay lại: còn đơn', async () => {
    const { ctrl, $, router, settle, boot, sellTwo, goto, flushDay, flushSold } = await setup({ roles: ['CINEMA_MANAGER'] });
    await boot();
    await sellTwo();
    await router.navigateByUrl('/soat-ve');
    await settle();
    ctrl.match(() => true);
    await goto('/quay?suat=s1');
    await flushDay();
    await flushSold();
    expect(text($('.pos-carthead'))).toBe('Đơn 9PUUA8UAĐã thanh toán · Tiền mặt');
    ctrl.expectNone((r) => r.method === 'DELETE');
  });

  it('hết phiên ở màn đã thanh toán, đăng nhập lại: còn đơn', async () => {
    const { ctrl, $, router, session, settle, boot, sellTwo, goto, flushDay, flushSold } = await setup();
    await boot();
    await sellTwo();
    const refresh = session.refresh().catch(() => undefined);
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).flush(...REFUSED);
    await refresh;
    await router.navigateByUrl('/dang-nhap');
    const login = session.login('a@b.c', 'mat-khau', true);
    ctrl.expectOne(`${AUTH}/login`).flush(tokens(3));
    await login;
    ctrl.match(() => true);
    await goto('/quay?suat=s1');
    await flushDay();
    await flushSold();
    expect($('.pos-done')).not.toBeNull();
  });

  const pickCinema = async (t: Page, id: string) => {
    const sel = t.$<HTMLSelectElement>('select[aria-label="Cụm rạp"]')!;
    sel.value = id;
    sel.dispatchEvent(new Event('change'));
    await t.settle();
  };
  const leaveBy: [string, (t: Page) => Promise<unknown>][] = [
    ['Đơn mới', async (t) => {
      vi.setSystemTime(new Date(later(NOW, 1)));
      await t.key('Enter');
    }],
    // ghế mới chưa giữ được: đơn cũ cũng không quay lại
    ['chọn ghế mới', async (t) => {
      t.seatEl('g8').click();
      await t.settle();
      t.ctrl.expectOne(HOLDS).flush({ code: 'SEAT_UNAVAILABLE', message: 'x', details: { seatIds: ['g8'] } }, { status: 409, statusText: 'x' });
    }],
    ['đổi suất', (t) => t.chooseShow('19:45')],
    ['Quay lại của trình duyệt', (t) => t.router.navigateByUrl('/quay?suat=s2')],
    ['đổi cụm', (t) => pickCinema(t, 'c2')],
    ['đăng xuất', async (t) => t.button('Đăng xuất')!.click()],
    ['khách sau hết giờ giữ ghế', async (t) => {
      t.seatEl('g8').click();
      await t.settle();
      t.ctrl.expectOne(HOLDS).flush(hold(['g8'], { holdId: 'h2' }));
      await t.settle();
      expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h2' });
      t.cart().expire();
      await t.settle();
      t.button('Chọn lại')!.click();
    }],
  ];
  it.each(leaveBy)('%s: tải lại không còn thấy đơn của khách trước', async (_name, exit) => {
    const old = await setup({}, CINEMAS);
    await old.boot();
    await old.sellTwo();
    expect(saved()).toEqual({ showtimeId: 's1', holdId: 'h1' });
    await exit(old);
    await old.settle();
    expect(old.$('.pos-done')).toBeNull();
    expect(saved()).toBeNull();
    const { ctrl, $, goto, flushDay } = await reload({}, CINEMAS);
    await goto('/quay?suat=s1');
    await flushDay();
    ctrl.expectNone((r) => r.url.startsWith(HOLDS));
    expect($('.pos-done')).toBeNull();
  });

  it('đơn tìm lại được cũng chỉ hiện tới khi sang khách khác', async () => {
    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's1', holdId: 'h1' }));
    const { ctrl, $, pressed, goto, flushDay, flushSold, chooseShow } = await setup();
    await goto('/quay?suat=s1');
    await flushDay();
    await flushSold();
    expect(saved()).not.toBeNull();
    await chooseShow('19:45');
    expect([pressed(), $('.pos-done'), saved()]).toEqual([['19:45'], null, null]);
    ctrl.expectNone((r) => r.url.startsWith(HOLDS));
  });

  it('người khác đăng nhập trên tab này: đơn của người trước bị 403 thì bỏ qua, bán bình thường', async () => {
    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's3', holdId: 'h1' }));
    const { ctrl, $, pressed, messages, settle, goto, flushDay, flushSeats, pick } = await setup({ id: 'u2', name: 'Người khác' });
    await goto();
    await flushDay();
    ctrl.expectOne(`${HOLDS}/h1`).flush({ code: 'HOLD_FORBIDDEN', message: 'Lượt giữ ghế không thuộc về bạn', details: {} }, { status: 403, statusText: 'x' });
    await settle();
    expect([pressed(), messages(), saved()]).toEqual([['19:30'], [], null]);
    await flushSeats();
    await pick('g9');
    expect([text($('.pos-line__seat')), $('.pos-done')]).toEqual(['G9', null]);
  });

  it('đơn của cụm khác cụm đang chọn: vé in đúng cụm, đúng địa chỉ', async () => {
    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 'x9', holdId: 'h1' }));
    const cinemas = CINEMAS.map((c) => ({ ...c, address: `Địa chỉ ${c.id}` })) as unknown as typeof CINEMAS;
    const { $, rap, button, pressed, goto, flushDay, flushSold } = await setup({}, cinemas);
    await goto();
    await flushDay();
    await flushSold({ ...ORDER, cinemaId: 'c2', showtime: { ...ORDER.showtime, id: 'x9', cinemaName: 'Mây Xanh Thủ Đức', startsAt: '2026-12-12T17:15:00Z' } });
    expect([rap.cinema()?.id, pressed()]).toEqual(['c1', ['19:30']]);
    expect($('.pos-done')).not.toBeNull();
    const printed = vi.spyOn(PrintService.prototype, 'print').mockResolvedValue();
    button('In lại')!.click();
    expect(printed.mock.calls[0][0][0]).toMatchObject({ cluster: 'Mây Xanh Thủ Đức', address: 'Địa chỉ c2', date: 'CN · 13/12/2026', time: '00:15' });
  });
});

describe('PosPage: tìm lại khách đang dở không phụ thuộc suất đang mở', () => {
  const late = (hm: string) => vi.setSystemTime(new Date(vn(hm)));
  beforeEach(() => sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's1', holdId: 'h1' })));

  it('không còn suất bán: vẫn hiện đơn đã thu, in được; Đơn mới thì hết', async () => {
    late('23:30');
    const { ctrl, $, button, settle, goto, flushDay, flushSold } = await setup();
    await goto('/quay?suat=s1');
    await flushDay(SHOWS, []);
    await flushSold();
    expect(text($('.pos-left'))).toContain('Hôm nay không còn suất đang bán');
    expect(text($('.pos-carthead'))).toBe('Đơn 9PUUA8UAĐã thanh toán · Tiền mặt');
    button('In lại')!.click();
    await vi.waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    vi.setSystemTime(new Date(later(vn('23:30'), 1)));
    button('Đơn mới')!.click();
    await settle();
    expect([$('.pos-done'), saved()]).toEqual([null, null]);
    ctrl.expectNone((r) => r.url.startsWith(HOLDS));
  });

  it('không tải được danh sách suất: vẫn hiện đơn đã thu', async () => {
    const { ctrl, $, settle, goto, flushSold } = await setup();
    await goto('/quay?suat=s1');
    offline(ctrl.expectOne(`${ADMIN}/movies`));
    await settle();
    await flushSold();
    expect(text($('.pos-carthead'))).toContain('Đơn 9PUUA8UAĐã thanh toán');
    expect(text($('.pos-left [role="alert"]'))).toContain('Mất kết nối mạng');
  });

  it('không còn suất nào mà hỏi đơn bị mất mạng: mỗi phút hỏi lại tới khi ra đơn', async () => {
    fakeIntervals();
    const { ctrl, $, settle, goto, flushDay, flushSold, messages } = await setup();
    await goto('/quay?suat=s1');
    offline(ctrl.expectOne(`${HOLDS}/h1`));
    await flushDay([]);
    expect(messages()[0]).toContain('Mất kết nối mạng');
    ctrl.expectNone(`${HOLDS}/h1`);
    vi.advanceTimersByTime(MINUTE);
    await settle();
    await flushSold();
    expect($('.pos-done')).not.toBeNull();
    vi.advanceTimersByTime(MINUTE);
    await settle();
    ctrl.expectNone((r) => r.url.startsWith(HOLDS));
    expect($('.pos-done')).not.toBeNull();
  });

  it('suất đã đóng bán mà hỏi bản lưu bị mất mạng: ở nguyên suất đó, mỗi phút hỏi lại, không nhả ghế', async () => {
    fakeIntervals();
    late('19:46');
    const { ctrl, $, pressed, messages, settle, released, goto, flushDay, flushSeats } = await setup();
    const ask = () => ctrl.expectOne(`${HOLDS}/h1`);
    await goto('/quay?suat=s1');
    offline(ask());
    await flushDay();
    offline(ask());
    await flushSeats();
    vi.advanceTimersByTime(MINUTE);
    await settle();
    expect(pressed()).toEqual(['19:30']);
    ask().flush(hold(['g9'], { expiresAt: vn('19:52') }));
    await settle();
    expect([pressed(), released(), text($('.pos-line__seat'))]).toEqual([['19:30'], [], 'G9']);
    expect(messages().join()).not.toContain('đã ngừng bán');
    vi.advanceTimersByTime(MINUTE);
    await settle();
    ctrl.expectNone(`${HOLDS}/h1`);
  });

  it('tải lại sau giờ đóng bán khi đang giữ ghế: mở lại đúng suất, ghế còn, thu được', async () => {
    late('19:46');
    const { ctrl, $, pressed, location, settle, released, goto, flushDay, flushSeats, give, key } = await setup();
    await goto('/quay?suat=s1');
    await flushDay();
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold(['g9', 'g10'], { expiresAt: vn('19:52') }));
    await settle();
    expect(released()).toEqual([]);
    expect([pressed(), location.path()]).toEqual([['19:30'], '/quay?suat=s1']);
    await flushSeats();
    expect(text($('.pos-carthead h2'))).toBe('2 ghế đã chọn');
    await give('200000');
    await key('Enter');
    ctrl.expectOne(SELL).flush(ORDER);
    await settle();
    expect(text($('.pos-carthead'))).toContain('Đơn 9PUUA8UAĐã thanh toán');
  });

  it('địa chỉ trỏ suất khác suất đang giữ ghế: mở suất đang giữ', async () => {
    const { ctrl, $, pressed, location, settle, released, goto, flushDay, flushSeats } = await setup();
    await goto('/quay?suat=s3');
    await flushDay();
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold(['g9']));
    await settle();
    expect([pressed(), location.path(), released()]).toEqual([['19:30'], '/quay?suat=s1', []]);
    await flushSeats();
    expect(text($('.pos-line__seat'))).toBe('G9');
  });

  it('đơn tìm thấy lúc bấm ghế ở suất đã đóng bán: hiện đơn, không nhảy sang suất khác', async () => {
    late('19:46');
    const { ctrl, $, seatEl, pressed, settle, goto, flushDay, flushSeats, flushSold } = await setup();
    const ask = () => ctrl.expectOne(`${HOLDS}/h1`);
    await goto('/quay?suat=s1');
    offline(ask());
    await flushDay();
    offline(ask());
    await flushSeats();
    seatEl('g8').click();
    await settle();
    await flushSold();
    expect([pressed(), text($('.pos-carthead .ad-micro'))]).toEqual([['19:30'], 'Đơn 9PUUA8UA']);
    ctrl.expectNone(HOLDS);
  });

  it('đang chờ hỏi bản lưu lúc bấm ghế: sang phút mới không mở lại giỏ, ghế vừa bấm còn nguyên', async () => {
    fakeIntervals();
    const { ctrl, $, seatEl, settle, goto, flushDay, flushSeats } = await setup();
    const ask = () => ctrl.expectOne(`${HOLDS}/h1`);
    await goto('/quay?suat=s1');
    offline(ask());
    await flushDay();
    offline(ask());
    await flushSeats();
    // chờ quá 15 giây là lời gọi tự hết hạn nên bấm ngay trước lúc sang phút
    vi.advanceTimersByTime(MINUTE - 5000);
    seatEl('g8').click();
    await settle();
    const slow = ask();
    vi.advanceTimersByTime(5000);
    await settle();
    ctrl.expectNone(`${HOLDS}/h1`);
    slow.flush({ code: 'HOLD_NOT_FOUND' }, { status: 404, statusText: 'Not Found' });
    await settle();
    ctrl.expectOne(HOLDS).flush(hold(['g8']), { status: 201, statusText: 'Created' });
    await settle();
    expect(text($('.pos-line__seat'))).toBe('G8');
  });

  it('suất đang giữ ghế không có trong danh sách của cụm: nhả ghế, mở suất mặc định', async () => {
    const { ctrl, pressed, settle, released, goto, flushDay } = await setup();
    await goto('/quay?suat=s1');
    await flushDay(SHOWS.filter((s) => s.id !== 's1'));
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold(['g9']));
    await settle();
    expect([released(), pressed(), saved()]).toEqual([[`${HOLDS}/h1`], ['19:45'], null]);
  });

  it('chưa hỏi xong bản lưu thì chưa mở suất nào', async () => {
    const { ctrl, $, pressed, key, search, settle, goto, flushDay } = await setup();
    await goto();
    await flushDay();
    expect($('.pos-left .cb-skel')).not.toBeNull();
    await search('mua he');
    $<HTMLInputElement>('input[aria-label="Tìm suất chiếu"]')!.focus();
    await key('Enter');
    expect(FakeSocket.all).toHaveLength(0);
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold([], { status: 'EXPIRED' }));
    await search('');
    await settle();
    expect(pressed()).toEqual(['19:30']);
  });
});

describe('PosPage: chưa rõ đã thu tiền, rời quầy rồi quay lại', () => {
  const TWO = hold(['g9', 'g10']);
  const banner = (t: Page) => text(t.$('.pos-cartbody .ad-banner--danger[role="alert"]'));
  /** Khách đưa 200.000 cho hai ghế, bấm Xác nhận rồi mất phản hồi. */
  const lose = async (user: Partial<StaffUser> = {}, cinemas = CINEMAS) => {
    const t = await setup(user, cinemas);
    await t.boot();
    await t.pickTwo();
    await t.give('200000');
    await t.key('Enter');
    offline(t.ctrl.expectOne(SELL));
    await t.settle();
    expect(banner(t)).toBe(LOST);
    return t;
  };
  const click = async (t: Page, label: string) => {
    t.$<HTMLAnchorElement>(`.pos-top a[aria-label="${label}"]`)!.click();
    await t.settle();
    expect(t.$('.pos')).toBeNull();
  };
  const expire = async (t: Page) => {
    const refresh = t.session.refresh().catch(() => undefined);
    await t.settle();
    t.ctrl.expectOne(`${AUTH}/refresh`).flush(...REFUSED);
    await refresh;
    await t.router.navigateByUrl('/dang-nhap');
  };
  const signIn = async (t: Page, user: Partial<StaffUser> = {}) => {
    const login = t.session.login('a@b.c', 'mat-khau', true);
    t.ctrl.expectOne(`${AUTH}/login`).flush(tokens(3, user));
    await login;
  };
  const noDelete = (t: Page) => t.ctrl.expectNone((r) => r.method === 'DELETE');
  const back = async (t: Page, url = '/quay') => {
    noDelete(t);
    t.ctrl.match(() => true);
    await t.goto(url);
  };

  const ways: [string, (t: Page) => Promise<Page>][] = [
    ...['Đơn hàng', 'Đổi mật khẩu', 'Về trang quản trị', 'Soát vé'].map((label): [string, (t: Page) => Promise<Page>] => [
      `sang ${label}`,
      async (t) => {
        await click(t, label);
        return t;
      },
    ]),
    ['F5', () => reload({ roles: ['TENANT_OWNER'] }, CINEMAS)],
    ['hết phiên, đăng nhập lại cùng người', async (t) => {
      await expire(t);
      await signIn(t, { roles: ['TENANT_OWNER'] });
      return t;
    }],
  ];
  it.each(ways)('%s: vẫn là màn chưa rõ, đủ ghế và tiền khách đưa; bấm lại đúng lượt giữ đó', async (_name, away) => {
    const t = await away(await lose({ roles: ['TENANT_OWNER'] }));
    await back(t);
    // chưa có câu trả lời nào của server
    expect([banner(t), t.sell().disabled]).toEqual([LOST, false]);
    await t.flushDay();
    await t.flushSeats();
    t.ctrl.expectOne(`${HOLDS}/h1`).flush(TWO);
    await t.settle();
    expect([banner(t), t.pressed(), t.location.path()]).toEqual([LOST, ['19:30'], '/quay?suat=s1']);
    expect(t.$$('.pos-line__seat').map(text)).toEqual(['G9', 'G10']);
    expect([t.money().value, t.money().readOnly, t.change()]).toEqual(['200.000', true, 'Tiền thối10.000\u00a0₫']);
    await t.chooseShow('19:45');
    expect(t.pressed()).toEqual(['19:30']);
    await t.key('Escape');
    noDelete(t);
    await t.key('Enter');
    const again = t.ctrl.expectOne(SELL);
    expect(again.request.body).toEqual({ holdId: 'h1', paymentMethod: 'CASH' });
    again.flush(ORDER);
    await t.settle();
    expect(text(t.$('.pos-done__change'))).toBe('10.000\u00a0₫');
    expect([banner(t), saved()]).toEqual(['', { showtimeId: 's1', holdId: 'h1' }]);
  });

  it('F5 ngay lúc đang chờ phản hồi cũng là chưa rõ', async () => {
    const old = await setup();
    await old.boot();
    await old.pickTwo();
    await old.give('200000');
    await old.key('Enter');
    old.ctrl.expectOne(SELL);
    const t = await reload();
    await t.goto();
    expect(banner(t)).toBe(LOST);
  });

  it('quẹt thẻ: nhớ đúng cách trả', async () => {
    const t = await setup();
    await t.boot();
    await t.pickTwo();
    await t.mouse(t.button('Thẻ tại quầy')!);
    t.sell().click();
    await t.settle();
    offline(t.ctrl.expectOne(SELL));
    await t.settle();
    await click(t, 'Đơn hàng');
    await back(t);
    await t.flushDay();
    await t.flushSeats();
    expect([banner(t), t.button('Thẻ tại quầy')!.getAttribute('aria-pressed')]).toEqual([LOST, 'true']);
    t.ctrl.expectOne(`${HOLDS}/h1`).flush(TWO);
    await t.settle();
    await t.key('Enter');
    expect((t.ctrl.expectOne(SELL).request.body as { paymentMethod: string }).paymentMethod).toBe('CARD');
  });

  it('quay lại lúc còn mất mạng: vẫn dặn, vẫn bấm lại được, không mời chọn ghế', async () => {
    const t = await lose();
    await click(t, 'Đơn hàng');
    await back(t);
    t.ctrl.match(() => true).filter((r) => !r.cancelled).forEach(offline);
    await t.settle();
    expect([banner(t), t.sell().disabled, text(t.$('.pos-carthead h2')), text(t.$('.pos-cartbody'))]).toEqual([LOST, false, '2 ghế đã chọn', LOST]);
    await t.key('Enter');
    t.ctrl.expectOne(SELL).flush(ORDER);
    await t.settle();
    expect(t.$('.pos-done')).not.toBeNull();
  });

  it('server đã ghi đơn: ra màn đã thanh toán như thường, không tự in', async () => {
    const t = await lose();
    await click(t, 'Đơn hàng');
    await back(t);
    await t.flushDay();
    await t.flushSeats();
    await t.flushSold();
    expect([text(t.$('.pos-carthead')), banner(t), t.messages()]).toEqual(['Đơn 9PUUA8UAĐã thanh toán · Tiền mặt', '', []]);
    expect(print).not.toHaveBeenCalled();
  });

  it('chắc chắn chưa thành đơn: về Đơn mới ở đúng suất đó, dặn đừng thu lần hai', async () => {
    const t = await setup();
    await t.boot('/quay?suat=s3', 's3');
    await t.pick('g9');
    await t.loseReply();
    await click(t, 'Đơn hàng');
    vi.setSystemTime(new Date(later(NOW, 11)));
    await back(t);
    await t.flushDay();
    t.ctrl.expectOne(`${HOLDS}/h1`).flush(hold([], { status: 'EXPIRED' }));
    await t.settle();
    await t.flushSeats('s3');
    expect([banner(t), text(t.$('.pos-carthead h2')), t.pressed(), t.messages(), saved()]).toEqual(['', 'Chưa có ghế', ['21:45'], [NOT_SOLD], null]);
    await t.pick('g8');
    expect(text(t.$('.pos-line__seat'))).toBe('G8');
  });

  it('đã đổi cụm ở khung: mở lại cụm của đơn đó và nói, không nhả ghế', async () => {
    const t = await lose({ roles: ['CINEMA_MANAGER'] });
    await click(t, 'Về trang quản trị');
    t.rap.selectCinema('c2');
    await back(t);
    expect([t.rap.cinema()?.id, banner(t), t.messages()]).toEqual(['c1', LOST, ['Đã mở lại Mây Xanh Quận 1 vì đơn đang chưa rõ thuộc cụm này.']]);
    t.ctrl.expectOne(`${HOLDS}/h1`).flush(TWO);
    await t.settle();
    noDelete(t);
    t.ctrl.match(() => true);
  });

  it('suất không còn trong danh sách (qua ngày, bị hủy): vẫn mở đúng suất đó', async () => {
    const t = await lose();
    await click(t, 'Đơn hàng');
    await back(t);
    await t.flushDay(SHOWS.filter((s) => s.id !== 's1'));
    t.ctrl.expectOne(`${HOLDS}/h1`).flush(TWO);
    await t.settle();
    await t.flushSeats();
    expect([banner(t), t.pressed(), t.$$('.pos-line__seat').map(text)]).toEqual([LOST, ['19:30'], ['G9', 'G10']]);
    noDelete(t);
  });

  it('người khác đăng nhập: không thấy giỏ, không hỏi server về nó, bán bình thường', async () => {
    const t = await lose();
    await expire(t);
    await signIn(t, { id: 'u2', name: 'Người khác' });
    await back(t);
    await t.flushDay();
    t.ctrl.expectNone((r) => r.url.startsWith(HOLDS));
    expect([banner(t), text(t.$('.pos-carthead h2')), t.messages()]).toEqual(['', 'Chưa có ghế', []]);
    await t.flushSeats();
    await t.pick('g8');
    expect(text(t.$('.pos-line__seat'))).toBe('G8');
  });

  /** Tab khác đăng nhập người khác: lần làm mới phiên của tab này nhận người đó, trang không tải lại. */
  const takeOver = async (t: Page) => {
    const refresh = t.session.refresh();
    await t.settle();
    t.ctrl.expectOne(`${AUTH}/refresh`).flush(tokens(5, { id: 'u2', name: 'Người khác' }));
    await refresh;
    await t.settle();
    t.ctrl.expectOne(TENANT_URL).flush(TENANT);
    t.ctrl.expectOne(CINEMAS_URL).flush(CINEMAS.slice(0, 1));
    await t.settle();
  };

  it('đổi người ngay trên trang: giỏ của người trước biến mất, không nhả hộ', async () => {
    const t = await lose();
    t.ctrl.match(() => true);
    await takeOver(t);
    expect([banner(t), text(t.$('.pos-carthead h2')), text(t.$('.pos-user__name b')), t.pressed()]).toEqual(['', 'Chưa có ghế', 'Người khác', ['19:30']]);
    t.ctrl.expectNone((r) => r.url.startsWith(HOLDS));
    expect(saved()).toMatchObject({ holdId: 'h1', unsure: { userId: 'u1' } });
  });

  it('đổi người lúc đang chờ thu: đơn của người trước không hiện, không in', async () => {
    const t = await setup();
    await t.boot();
    await t.pickTwo();
    await t.give('200000');
    await t.key('Enter');
    const sell = t.ctrl.expectOne(SELL);
    await takeOver(t);
    sell.flush(ORDER);
    await new Promise((r) => setTimeout(r, 50));
    expect([t.$('.pos-done'), print.mock.calls.length]).toEqual([null, 0]);
    t.ctrl.match(() => true);
  });
});

describe('PosPage: giữ giỏ khi sang Đơn hàng', () => {
  const away = async (t: Page) => {
    t.$<HTMLAnchorElement>('.pos-top a[aria-label="Đơn hàng"]')!.click();
    await t.settle();
    t.ctrl.match(() => true);
  };
  const expired = async (t: Page) => {
    t.ctrl.expectOne(`${HOLDS}/h1`).flush(hold([], { status: 'EXPIRED' }));
    await t.settle();
  };

  it('hết giờ giữ lúc đang xem đơn: nói rõ, mở lại đúng suất đang bán', async () => {
    const t = await setup();
    await t.boot('/quay?suat=s3', 's3');
    await t.pick('g9');
    await away(t);
    vi.setSystemTime(new Date(later(NOW, 11)));
    await t.goto();
    await t.flushDay();
    await expired(t);
    expect([t.messages(), t.pressed(), saved()]).toEqual([[LAPSED], ['21:45'], null]);
  });

  it('suất đó đã đóng bán, hoặc địa chỉ chỉ rõ suất khác: vẫn nói, mở suất kia', async () => {
    const t = await setup();
    await t.boot();
    await t.pick('g9');
    await away(t);
    vi.setSystemTime(new Date(vn('19:46')));
    await t.goto();
    await t.flushDay();
    await expired(t);
    expect([t.messages(), t.pressed()]).toEqual([[LAPSED], ['21:45']]);
    t.ctrl.match(() => true);
    TestBed.resetTestingModule();

    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's3', holdId: 'h1' }));
    vi.setSystemTime(new Date(NOW));
    const u = await setup();
    await u.goto('/quay?suat=s2');
    await u.flushDay();
    await expired(u);
    expect([u.messages(), u.pressed()]).toEqual([[LAPSED], ['19:45']]);
  });

  describe('giỏ trống: mở lại suất đang xem', () => {
    const at = async (id: string, time: string, user: Partial<StaffUser> = {}) => {
      const t = await setup(user, CINEMAS);
      await t.boot();
      await t.chooseShow(time);
      await t.flushSeats(id);
      await away(t);
      return t;
    };

    it('còn bán thì mở lại, hết bán thì về mặc định', async () => {
      const t = await at('s3', '21:45');
      await t.goto();
      await t.flushDay();
      expect([t.pressed(), t.location.path()]).toEqual([['21:45'], '/quay?suat=s3']);
      await away(t);
      await t.goto();
      await t.flushDay(SHOWS.map((s) => (s.id === 's3' ? { ...s, status: 'CANCELLED' } : s)));
      expect([t.pressed(), t.messages()]).toEqual([['19:30'], []]);
    });

    it('địa chỉ chỉ rõ suất khác thì theo địa chỉ', async () => {
      const t = await at('s3', '21:45');
      await t.goto('/quay?suat=s2');
      await t.flushDay();
      expect(t.pressed()).toEqual(['19:45']);
    });

    it.each<[string, (t: Page) => Promise<void>]>([
      ['ở quầy', async (t) => {
        await t.goto();
        await t.flushDay();
        const sel = t.$<HTMLSelectElement>('select')!;
        sel.value = 'c2';
        sel.dispatchEvent(new Event('change'));
        await t.settle();
        // rời quầy trước khi suất của cụm kia kịp về
        await away(t);
      }],
      ['ở khung', async (t) => {
        t.rap.selectCinema('c2');
        await t.goto();
        await t.flushDay([]);
        await away(t);
      }],
    ])('đổi cụm %s thì quên', async (_name, change) => {
      const t = await at('s3', '21:45');
      await change(t);
      t.rap.selectCinema('c1');
      await t.goto();
      await t.flushDay();
      expect(t.pressed()).toEqual(['19:30']);
    });

    it('người khác đăng nhập trên tab này thì về mặc định', async () => {
      const t = await at('s3', '21:45');
      void t.session.logout();
      const login = t.session.login('a@b.c', 'mat-khau', true);
      t.ctrl.expectOne(`${AUTH}/login`).flush(tokens(3, { id: 'u2' }));
      await login;
      await t.goto();
      await t.flushDay();
      expect(t.pressed()).toEqual(['19:30']);
    });
  });

  it('đổi cụm ở khung rồi về quầy: ghế được nhả và nói rõ', async () => {
    const t = await setup({}, CINEMAS);
    await t.boot();
    await t.pick('g9');
    await away(t);
    t.rap.selectCinema('c2');
    await t.goto();
    await t.flushDay([show('t1', '20:00', 'm1', 'Phòng 1', { cinemaId: 'c2' })]);
    t.ctrl.expectOne(`${HOLDS}/h1`).flush(hold(['g9']));
    await t.settle();
    expect(t.released()).toEqual([`${HOLDS}/h1`]);
    await t.settle();
    expect([t.messages(), t.pressed(), saved()]).toEqual([[RELEASED], ['20:00'], null]);
  });
});

describe('PosPage: suất sau 0 giờ', () => {
  const khuya = show('khuya', '00:15', 'm1', 'Phòng 5', { startsAt: '2026-12-12T17:15:00Z', endsAt: '2026-12-12T19:38:00Z', salesCloseAt: '2026-12-12T17:30:00Z' });

  it('bán được từ tối hôm trước, ghi rõ ngày mai; qua nửa đêm thì thôi ghi', async () => {
    fakeIntervals();
    vi.setSystemTime(new Date(vn('23:45')));
    const { ctrl, $, buttons, pressed, settle, goto, flushDay, flushSeats, pick } = await setup();
    await goto();
    await flushDay(SHOWS, [khuya]);
    expect(buttons().map((b) => text(b.querySelector('.pos-show__meta')))).toEqual(['T13 Phòng 5 · sau 30 phút · ngày mai']);
    expect(pressed()).toEqual(['00:15']);
    expect(text($('.pos-showhead__meta'))).toBe('Phòng 5 · 00:15 – 02:23 · 2D Phụ đề · ngày mai');
    await flushSeats('khuya');
    await pick('g9');
    vi.setSystemTime(new Date('2026-12-12T17:00:00Z'));
    vi.advanceTimersByTime(1000);
    await settle();
    expect(text(buttons()[0])).toContain('Phòng 5 · sau 15 phút');
    expect(text($('.pos-left')) + text($('.pos-showhead'))).not.toContain('ngày mai');
    expect(text($('.pos-line__seat'))).toBe('G9');
    ctrl.match(() => true);
  });
});
