import { Location } from '@angular/common';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { NavigationEnd, provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Availability, HoldResult, MovieView, OrderView, SeatMapSnapshot, SeatStateDto, ServerClock, serverTimeInterceptor, ShowtimeView, StaffUser } from '@cinema/api-client';
import { WEB_SOCKET_FACTORY } from '@cinema/realtime';
import { SeatData, SeatMapComponent } from '@cinema/seat-map';
import { ToastService } from '@cinema/ui';
import { RapStore } from '../../core/rap.store';
import { AUTH, CINEMAS, CINEMAS_URL, REFUSED, TENANT, TENANT_URL, tokens } from '../../core/session.fixture';
import { SessionStore } from '../../core/session.store';
import { FakeResizeObserver } from '../../shared/resize-observer.fixture';
import { CounterCart } from './counter-cart';
import { PosPage } from './pos.page';

const ADMIN = '/api/v1/core/admin';
const B = '/api/v1/booking';
const HOLDS = `${B}/holds`;
const SELL = `${B}/counter/orders`;
const LOST = 'Chưa biết đơn đã ghi nhận hay chưa. Bấm Xác nhận lại để kiểm tra, đừng thu tiền lần hai.';
const SAVED = 'cb-pos-hold';
const MINUTE = 60_000;

/** 19:12 T7 12/12/2026 giờ VN. */
const NOW = '2026-12-12T12:12:00Z';
const vn = (hm: string) => new Date(`2026-12-12T${hm}:00+07:00`).toISOString();
const later = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * MINUTE).toISOString();

const movie = (id: string, title: string, ageRating: string, durationMinutes = 128): MovieView => ({
  id, title, durationMinutes, ageRating, genres: [], language: null, description: null, director: null, castNames: null, posterUrl: null,
  releaseDate: null, status: 'NOW_SHOWING',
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
const ORDER = { id: 'o1', code: '9PUUA8UA', status: 'PAID', amount: 190000, seats: [{ label: 'G9' }, { label: 'G10' }] } as OrderView;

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

async function setup(user: Partial<StaffUser> = {}, cinemas = CINEMAS.slice(0, 1)) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [{ path: 'quay', component: PosPage }, { path: 'cham', component: Blank, canActivate: [() => slow] }, { path: '**', component: Blank }],
        withComponentInputBinding(),
      ),
      provideHttpClient(withInterceptors([serverTimeInterceptor])),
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
  const seatsUrl = (id: string) => `${B}/showtimes/${id}/seats`;
  const dayCalls = () => ctrl.match((r) => r.url === `${ADMIN}/showtimes`);
  const availCalls = () => ctrl.match((r) => r.url === `${B}/showtimes/availability`);
  const flushDay = async (shows = SHOWS) => {
    ctrl.match((r) => r.url === `${ADMIN}/movies`).forEach((r) => r.flush(MOVIES));
    const calls = dayCalls();
    expect(calls).toHaveLength(1);
    calls[0].flush(shows);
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
  const messages = () => TestBed.inject(ToastService).toasts().map((t) => t.message);
  const released = () => ctrl.match((r) => r.method === 'DELETE').map((r) => (r.flush(null), r.request.url));
  return {
    harness, ctrl, router, location, session, rap, root, $, $$, settle, seatsUrl, dayCalls, availCalls, flushDay, flushAvail, flushSeats, goto, boot, goLive,
    seatEl, pick, loseReply, cart, map, buttons, times, pressed, chooseShow, button, search, messages, released,
  };
}

/** Giả cả nhịp hỏi. Angular và settle() vẫn dùng setTimeout thật. */
function fakeIntervals() {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date(NOW));
}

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
  slow = new Promise((r) => (leave = () => r(true)));
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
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
    await flushDay([]);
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
    expect(create.request.body).toEqual({ showtimeId: 's1', seatIds: ['g9'] });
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
    expect(ctrl.expectOne(HOLDS).request.body).toEqual({ showtimeId: 's1', seatIds: ['g8', 'g9', 'g10'] });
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

describe('PosPage: tải lại trang, hết phiên', () => {
  it('đơn đã thu tiền tìm thấy khi mở lại thì báo ở giỏ', async () => {
    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's1', holdId: 'h1' }));
    const { ctrl, $, settle, goto, flushDay, flushSeats, pick } = await setup();
    await goto('/quay?suat=s1');
    await flushDay();
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold([], { status: 'CONVERTED', orderId: 'o1' }));
    await settle();
    ctrl.expectOne(`${B}/admin/orders/o1`).flush({ order: ORDER });
    await settle();
    await flushSeats();
    const note = () => text($('.pos-cartbody [role="status"]'));
    expect(note()).toContain('Đơn 9PUUA8UA đã thanh toán');
    expect(note()).toContain('G9, G10');
    await pick('g8');
    expect(note()).toBe('');
  });

  it('đơn đã thu tìm thấy muộn, lúc chọn ghế tiếp', async () => {
    sessionStorage.setItem(SAVED, JSON.stringify({ showtimeId: 's1', holdId: 'h1' }));
    const { ctrl, $, seatEl, settle, goto, flushDay, flushSeats } = await setup();
    await goto('/quay?suat=s1');
    await flushDay();
    offline(ctrl.expectOne(`${HOLDS}/h1`));
    await settle();
    await flushSeats();
    expect($('.pos-cartbody [role="status"]')).toBeNull();
    seatEl('g8').click();
    await settle();
    ctrl.expectOne(`${HOLDS}/h1`).flush(hold([], { status: 'CONVERTED', orderId: 'o1' }));
    await settle();
    ctrl.expectOne(`${B}/admin/orders/o1`).flush({ order: ORDER });
    await settle();
    expect(text($('.pos-cartbody [role="status"]'))).toContain('Đơn 9PUUA8UA đã thanh toán');
    ctrl.expectNone(HOLDS);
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
