import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { CheckinResult, CheckinStats, MovieView, serverTimeInterceptor, ShowtimeView, StaffUser } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { RapStore } from '../../core/rap.store';
import { SessionExpiredComponent } from '../../core/session-expired';
import { AUTH, CINEMAS, CINEMAS_URL, REFUSED, TENANT, TENANT_URL, tokens } from '../../core/session.fixture';
import { SessionStore } from '../../core/session.store';
import { FeedbackDone, GateFeedback } from './feedback';
import { GatePage } from './gate.page';
import { GateSession } from './gate-session';
import { CameraState, QR_DECODER, QrScanner } from './qr-scanner';

const ADMIN = '/api/v1/core/admin';
const CHECK = '/api/v1/booking/checkin';
const MINUTE = 60_000;
/** 19:12 T7 12/12/2026 giờ VN. */
const NOW = '2026-12-12T12:12:00Z';
const vn = (hm: string, day = 12) => new Date(`2026-12-${day}T${hm}:00+07:00`).toISOString();
const later = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * MINUTE).toISOString();

const movie = (id: string, title: string): MovieView => ({
  id, title, durationMinutes: 128, ageRating: 'T13', genres: [], language: null, description: null, director: null, castNames: null, posterUrl: null,
  releaseDate: null, status: 'NOW_SHOWING', version: 0,
});
const MOVIES = [movie('m1', 'Hành Tinh Cuối Cùng'), movie('m2', 'Mùa Hè Ở Phố Cũ')];
const show = (id: string, hm: string, roomName: string, movieId = 'm1', p: Partial<ShowtimeView> = {}): ShowtimeView => ({
  id, cinemaId: 'c1', roomId: roomName, roomName, movieId, movieTitle: MOVIES.find((m) => m.id === movieId)!.title, startsAt: vn(hm),
  endsAt: later(vn(hm), 143), salesCloseAt: later(vn(hm), 15), format: '2D', language: 'SUB', status: 'ON_SALE',
  prices: { NORMAL: 75000, VIP: 95000, COUPLE: 180000 }, ...p,
});
/** cu đã hết phim từ 18:08. */
const SHOWS = [show('cu', '16:00', 'Phòng 2', 'm2', { status: 'CLOSED' }), show('s1', '19:30', 'Phòng 3'), show('s2', '19:45', 'Phòng 1', 'm2'), show('s3', '21:45', 'Phòng 5')];
const S1 = '19:30 · Hành Tinh Cuối Cùng · Phòng 3';
const ALL = 'Tất cả suất hôm nay';
const LOST = 'Chưa kiểm được vé. Quét lại nhé.';

const result = (p: Partial<CheckinResult> = {}): CheckinResult => ({
  result: 'VALID', seatLabels: ['F7', 'F8'], roomName: 'Phòng 3', startsAt: vn('19:30'), usedAt: null, cinemaId: 'c1', cinemaName: 'Mây Xanh Quận 1',
  movieTitle: 'Hành Tinh Cuối Cùng', orderCode: '9PUUA8UA', guests: 2, ...p,
});
const USED = result({ result: 'ALREADY_USED', seatLabels: ['H4'], usedAt: vn('19:05'), guests: 1 });
const guests = (guestsIn: number, all: number): CheckinStats => ({ checkedIn: guestsIn, sold: all, guestsIn, guests: all });

@Component({ template: '' })
class Blank {}

class FakeScanner {
  readonly state = signal<CameraState>('on');
  video?: HTMLVideoElement;
  /** Camera đọc được mã này. */
  see: (text: string) => void = () => undefined;
  readonly start = vi.fn((video: HTMLVideoElement, onSeen: (text: string) => void) => {
    [this.video, this.see] = [video, onSeen];
    return Promise.resolve();
  });
}
class FakeFeedback {
  readonly locked = signal(false);
  done: FeedbackDone = { sound: true, vibrate: true };
  readonly unlock = vi.fn();
  readonly play = vi.fn<(ok: boolean) => FeedbackDone>(() => this.done);
}

const text = (e: Element | null | undefined) => (e?.textContent ?? '').replace(/[ \n]+/g, ' ').trim();
const offline = (r: TestRequest) => r.error(new ProgressEvent('error'));

async function setup({ user = {}, cinemas = CINEMAS.slice(0, 1), real = false }: { user?: Partial<StaffUser>; cinemas?: typeof CINEMAS; real?: boolean } = {}) {
  const [scanner, feedback] = [new FakeScanner(), new FakeFeedback()];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: 'soat-ve', component: GatePage }, { path: '**', component: Blank }]),
      provideHttpClient(withInterceptors([serverTimeInterceptor])),
      provideHttpClientTesting(),
      { provide: QR_DECODER, useValue: () => Promise.resolve(() => null) },
    ],
  });
  if (!real) {
    const fakes = [{ provide: QrScanner, useValue: scanner }, { provide: GateFeedback, useValue: feedback }];
    TestBed.overrideComponent(GatePage, { set: { providers: [GateSession, ...fakes] } });
  }
  const harness = await RouterTestingHarness.create();
  const ctrl = TestBed.inject(HttpTestingController);
  const router = TestBed.inject(Router);
  const session = TestBed.inject(SessionStore);
  const rap = TestBed.inject(RapStore);
  const login = session.login('a@b.c', 'mat-khau', true);
  ctrl.expectOne(`${AUTH}/login`).flush(tokens(1, { roles: ['TICKET_CHECKER'], name: 'Thanh Hà', ...user }));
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
  const dayCalls = () => ctrl.match((r) => r.url === `${ADMIN}/showtimes`);
  const statsCalls = () => ctrl.match((r) => r.url === `${CHECK}/stats`);
  const checkCalls = () => ctrl.match((r) => r.url === CHECK);
  const goto = async () => {
    await harness.navigateByUrl('/soat-ve');
    await settle();
  };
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
  const flushStats = async (s = guests(86, 120)) => {
    const calls = statsCalls();
    expect(calls).toHaveLength(1);
    calls[0].flush(s);
    await settle();
    return calls[0].request.params.get('showtimeId');
  };
  const boot = async () => {
    await goto();
    await flushDay();
    await flushStats();
  };
  /** Đưa mã vào khung; trả về lời gọi kiểm vé (nếu có gửi). */
  const scan = async (qr: string) => {
    scanner.see(qr);
    await settle();
    return checkCalls();
  };
  const scanned = async (r: CheckinResult, qr = 'T.1') => {
    const [call] = await scan(qr);
    call.flush(r);
    await settle();
    return call.request.body;
  };
  const select = (label: string) => $<HTMLSelectElement>(`select[aria-label="${label}"]`);
  const options = () => [...select('Suất đang soát')!.options].map(text);
  const chosen = () => text(select('Suất đang soát')?.selectedOptions[0]);
  const choose = async (label: string, option: string) => {
    const sel = select(label)!;
    sel.value = [...sel.options].find((o) => text(o) === option)!.value;
    sel.dispatchEvent(new Event('change'));
    await settle();
  };
  const pick = (option: string) => choose('Suất đang soát', option);
  const count = () => text($('.gt-count'));
  const button = (name: string) => $$<HTMLButtonElement>('button').find((b) => (b.getAttribute('aria-label') ?? text(b)).startsWith(name));
  const click = async (name: string) => {
    button(name)!.click();
    await settle();
  };
  const tapCamera = async () => {
    $('.gt-cam')!.click();
    await settle();
  };
  const box = () => $<HTMLInputElement>('.cb-sheet input');
  const type = async (value: string) => {
    box()!.value = value;
    box()!.dispatchEvent(new Event('input'));
    await settle();
  };
  const expire = async () => {
    const refresh = session.refresh().catch(() => undefined);
    await settle();
    ctrl.expectOne(`${AUTH}/refresh`).flush(...REFUSED);
    await refresh;
    await settle();
  };
  const messages = () => TestBed.inject(ToastService).toasts().map((t) => t.message);
  return {
    harness, ctrl, router, session, rap, scanner, feedback, root, $, $$, settle, dayCalls, statsCalls, checkCalls, goto, flushDay, flushStats, boot, scan, scanned,
    select, options, chosen, choose, pick, count, button, click, tapCamera, box, type, expire, messages,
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
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
  document.documentElement.dataset['theme'] = 'light';
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW));
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  Reflect.deleteProperty(document, 'visibilityState');
  Reflect.deleteProperty(navigator, 'mediaDevices');
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-theme');
});

describe('GatePage: suất và bộ đếm', () => {
  it('đầu trang và bộ đếm', async () => {
    const { $, count, goto, flushDay, flushStats, select } = await setup();
    await goto();
    expect($('.gt-head .cb-skel')).not.toBeNull();
    const params = await flushDay();
    expect([params.get('cinemaId'), params.get('date')]).toEqual(['c1', '2026-12-12']);
    // chưa có số thì không hiện 0
    expect(count()).toBe('Đã vào–');
    expect(await flushStats()).toBe('s1');
    expect(text($('h1'))).toBe('Soát vé');
    expect(text($('.gt-bar .ad-avatar'))).toBe('TH');
    expect(count()).toBe('Đã vào86/ 120còn 34 khách');
    expect(text($('.gt-count b'))).toBe('86');
    expect($('.gt-count')!.getAttribute('aria-label')).toBe('Đã vào 86 trên 120 khách');
    expect(parseFloat($('.gt-track > span')!.style.width)).toBeCloseTo(71.67, 1);
    // một cụm thì không có ô chọn cụm
    expect(select('Cụm rạp')).toBeNull();
    // data-theme khai lại --brand, che màu rạp đặt ở <html>
    expect($('[data-theme]')).toBeNull();
  });

  it('mặc định suất gần giờ nhất', async () => {
    const { chosen, options, boot, ctrl } = await setup();
    await boot();
    expect(options()).toEqual(['16:00 · Mùa Hè Ở Phố Cũ · Phòng 2', S1, '19:45 · Mùa Hè Ở Phố Cũ · Phòng 1', '21:45 · Hành Tinh Cuối Cùng · Phòng 5', ALL]);
    expect(chosen()).toBe(S1);
    ctrl.expectNone(() => true);
  });

  it('tất cả suất gửi danh sách id', async () => {
    const { count, pick, flushStats, scanned, boot } = await setup();
    await boot();
    await pick(ALL);
    // bộ đếm cộng mọi suất trong danh sách
    expect(await flushStats(guests(200, 480))).toBe('cu,s1,s2,s3');
    expect(count()).toContain('200/ 480');
    expect(await scanned(result())).toEqual({ qr: 'T.1', showtimeIds: ['cu', 's1', 's2', 's3'] });
  });

  it('đổi suất: số khách của suất cũ về muộn không ghi đè', async () => {
    fakeIntervals();
    const { count, pick, statsCalls, settle, boot } = await setup();
    await boot();
    vi.advanceTimersByTime(15_000);
    const [old] = statsCalls();
    await pick('21:45 · Hành Tinh Cuối Cùng · Phòng 5');
    // số của suất 19:30 không đứng dưới tên suất 21:45
    expect(count()).toBe('Đã vào–');
    const [fresh] = statsCalls();
    expect(fresh.request.params.get('showtimeId')).toBe('s3');
    old.flush(guests(90, 120));
    await settle();
    expect(count()).toBe('Đã vào–');
    fresh.flush(guests(3, 40));
    await settle();
    expect(count()).toContain('3/ 40');
    // chọn nhầm rồi quay lại ngay
    await pick(S1);
    await pick('21:45 · Hành Tinh Cuối Cùng · Phòng 5');
    const [wrong] = statsCalls();
    wrong.flush(guests(91, 120));
    await settle();
    expect(count()).toContain('3/ 40');
  });

  it('hai lần hỏi cùng suất về lộn thứ tự: giữ số mới hơn', async () => {
    fakeIntervals();
    const { count, statsCalls, scanned, settle, boot } = await setup();
    await boot();
    vi.advanceTimersByTime(15_000);
    const [slow] = statsCalls();
    await scanned(result());
    const [fast] = statsCalls();
    fast.flush(guests(95, 120));
    slow.flush(guests(90, 120));
    await settle();
    expect(count()).toContain('95/ 120');
  });

  it('hỏi số khách bị lỗi thì giữ số cũ', async () => {
    fakeIntervals();
    const { $, count, statsCalls, settle, messages, boot } = await setup();
    await boot();
    vi.advanceTimersByTime(15_000);
    offline(statsCalls()[0]);
    await settle();
    expect(count()).toBe('Đã vào86/ 120còn 34 khách');
    expect([$('[role="alert"]'), messages()]).toEqual([null, []]);
  });

  it('chưa bán vé nào thì thanh 0%', async () => {
    const { $, count, goto, flushDay, flushStats } = await setup();
    await goto();
    await flushDay();
    await flushStats(guests(0, 0));
    expect(count()).toBe('Đã vào0/ 0còn 0 khách');
    expect($('.gt-track > span')!.style.width).toBe('0%');
  });

  it('hỏi số khách mỗi 15 giây, tab ẩn thì dừng, hiện lại hỏi ngay', async () => {
    fakeIntervals();
    const { count, statsCalls, flushStats, settle, boot } = await setup();
    await boot();
    vi.advanceTimersByTime(15_000);
    await flushStats(guests(90, 120));
    expect(count()).toContain('90/ 120');
    setVisibility('hidden');
    vi.advanceTimersByTime(60_000);
    expect(statsCalls()).toHaveLength(0);
    setVisibility('visible');
    await settle();
    expect(statsCalls()).toHaveLength(1);
  });
});

describe('GatePage: danh sách suất', () => {
  const S3 = '21:45 · Hành Tinh Cuối Cùng · Phòng 5';

  it('tab hiện lại, tải lại định kỳ: không đổi suất đã chọn tay', async () => {
    fakeIntervals();
    const { ctrl, chosen, options, pick, flushStats, dayCalls, settle, flushDay, scan, boot } = await setup();
    await boot();
    await pick('16:00 · Mùa Hè Ở Phố Cũ · Phòng 2');
    await flushStats();
    setVisibility('hidden');
    setVisibility('visible');
    await settle();
    await flushDay([...SHOWS, show('moi', '20:30', 'Phòng 1', 'm2')]);
    expect(options()).toContain('20:30 · Mùa Hè Ở Phố Cũ · Phòng 1');
    expect(chosen()).toBe('16:00 · Mùa Hè Ở Phố Cũ · Phòng 2');
    vi.advanceTimersByTime(5 * MINUTE);
    await settle();
    ctrl.match((r) => r.url === `${ADMIN}/movies`).forEach(offline);
    dayCalls().forEach(offline);
    await settle();
    // tải lại lỗi: giữ danh sách cũ
    expect(chosen()).toBe('16:00 · Mùa Hè Ở Phố Cũ · Phòng 2');
    expect((await scan('T.1'))[0].request.body.showtimeIds).toEqual(['cu']);
  });

  it('chọn tay Tất cả suất: danh sách thêm suất thì soát cả suất mới', async () => {
    fakeIntervals();
    const { chosen, pick, flushStats, settle, flushDay, scan, count, statsCalls, boot } = await setup();
    await boot();
    await pick(ALL);
    await flushStats(guests(200, 480));
    vi.advanceTimersByTime(5 * MINUTE);
    statsCalls();
    await settle();
    await flushDay([...SHOWS, show('moi', '20:30', 'Phòng 1', 'm2')]);
    expect(chosen()).toBe(ALL);
    // hỏi số mới ngay, trong lúc chờ vẫn còn số cũ
    expect(count()).toContain('200/ 480');
    expect(statsCalls().map((r) => r.request.params.get('showtimeId'))).toEqual(['cu,s1,s2,moi,s3']);
    expect((await scan('T.1'))[0].request.body.showtimeIds).toEqual(['cu', 's1', 's2', 'moi', 's3']);
  });

  it('suất trang tự chọn: còn chiếu thì giữ, hết phim thì sang suất gần nhất và báo', async () => {
    fakeIntervals();
    const { chosen, messages, settle, flushDay, boot } = await setup();
    await boot();
    // 20:50: suất 21:45 gần hơn nhưng khách suất 19:30 vẫn có thể vào muộn
    vi.setSystemTime(new Date(vn('20:50')));
    vi.advanceTimersByTime(5 * MINUTE);
    await settle();
    await flushDay(SHOWS, []);
    expect([chosen(), messages()]).toEqual([S1, []]);
    vi.setSystemTime(new Date(vn('21:39')));
    vi.advanceTimersByTime(5 * MINUTE);
    await settle();
    await flushDay(SHOWS, []);
    expect([chosen(), messages()]).toEqual([S3, ['Đã chuyển sang soát suất 21:45']]);
  });

  it('suất đang chọn bị hủy thì sang suất gần nhất và báo', async () => {
    fakeIntervals();
    const { chosen, messages, pick, flushStats, settle, flushDay, boot } = await setup();
    await boot();
    await pick(S3);
    await flushStats();
    vi.advanceTimersByTime(5 * MINUTE);
    await settle();
    await flushDay(SHOWS.map((s) => (s.id === 's3' ? { ...s, status: 'CANCELLED' as const } : s)));
    expect([chosen(), messages()]).toEqual([S1, ['Đã chuyển sang soát suất 19:30']]);
  });

  it('khuya: suất sau 0 giờ có sẵn từ tối, ghi rõ ngày mai, tính trong Tất cả suất hôm nay', async () => {
    vi.setSystemTime(new Date(vn('23:45')));
    const { ctrl, options, chosen, pick, goto, flushDay, flushStats, scanned } = await setup();
    await goto();
    const khuya = show('khuya', '00:15', 'Phòng 5', 'm1', { startsAt: vn('00:15', 13), endsAt: vn('02:38', 13), salesCloseAt: vn('00:30', 13) });
    await flushDay([show('toi', '22:30', 'Phòng 3')], [khuya, show('mai', '09:00', 'Phòng 3', 'm1', { startsAt: vn('09:00', 13), endsAt: vn('11:23', 13) })]);
    expect(options()).toEqual(['22:30 · Hành Tinh Cuối Cùng · Phòng 3', '00:15 · Hành Tinh Cuối Cùng · Phòng 5 · ngày mai', ALL]);
    // cửa đang mở cho suất sắp chiếu
    expect(chosen()).toBe('00:15 · Hành Tinh Cuối Cùng · Phòng 5 · ngày mai');
    expect(await flushStats()).toBe('khuya');
    await pick(ALL);
    expect(await flushStats()).toBe('toi,khuya');
    expect(await scanned(result({ startsAt: vn('00:15', 13) }))).toEqual({ qr: 'T.1', showtimeIds: ['toi', 'khuya'] });
    ctrl.match(() => true);
  });

  it('sang ngày mới thì tải lại danh sách; suất tối qua ghi rõ hôm qua', async () => {
    fakeIntervals();
    vi.setSystemTime(new Date(vn('23:50')));
    const { ctrl, dayCalls, settle, goto, flushDay, flushStats, options, chosen } = await setup();
    await goto();
    await flushDay([show('khuya', '22:30', 'Phòng 3')], []);
    await flushStats();
    vi.advanceTimersByTime(4 * MINUTE);
    expect(dayCalls()).toHaveLength(0);
    vi.advanceTimersByTime(30_000);
    vi.setSystemTime(new Date(vn('00:00', 13)));
    vi.advanceTimersByTime(15_000);
    await settle();
    ctrl.match((r) => r.url === `${ADMIN}/movies`).forEach((r) => r.flush(MOVIES));
    const calls = dayCalls();
    expect(calls.map((r) => r.request.params.get('date')).sort()).toEqual(['2026-12-12', '2026-12-13']);
    for (const c of calls) c.flush(c.request.params.get('date') === '2026-12-12' ? [show('khuya', '22:30', 'Phòng 3')] : [show('mai', '22:30', 'Phòng 3', 'm1', { startsAt: vn('22:30', 13), endsAt: vn('23:59', 13) })]);
    await settle();
    expect(options()).toEqual(['22:30 · Hành Tinh Cuối Cùng · Phòng 3 · hôm qua', '22:30 · Hành Tinh Cuối Cùng · Phòng 3', ALL]);
    expect(chosen()).toBe('22:30 · Hành Tinh Cuối Cùng · Phòng 3 · hôm qua');
  });

  it('tải danh sách lỗi: báo, Thử lại được, chưa có danh sách thì không soát', async () => {
    const { ctrl, $, button, click, settle, scan, type, chosen, goto, flushDay } = await setup();
    await goto();
    offline(ctrl.expectOne(`${ADMIN}/movies`));
    await settle();
    ctrl.match(() => true);
    expect(text($('.gt-head [role="alert"]'))).toContain('Mất kết nối mạng');
    expect($('.gt-count')).toBeNull();
    expect(await scan('T.1')).toEqual([]);
    expect(text($('.gt > [role="alert"]'))).toBe('Chưa có danh sách suất để soát. Bạn đợi chút rồi thử lại nhé.');
    await click('Nhập mã tay');
    await type('9PUUA8UA-1');
    expect(button('Kiểm tra vé')!.disabled).toBe(true);
    expect(text($('.cb-sheet .cb-field__hint'))).toBe('Chưa có danh sách suất nên chưa kiểm tra vé được.');
    ctrl.expectNone((r) => r.url === CHECK);
    await click('Đóng');
    await click('Thử lại');
    await flushDay();
    expect(chosen()).toBe(S1);
    expect($('[role="alert"]')).toBeNull();
    expect(await scan('T.1')).toHaveLength(1);
  });

  it('cụm không có suất nào: báo, Tải lại được, không soát', async () => {
    const { $, click, scan, chosen, select, goto, flushDay, statsCalls } = await setup();
    await goto();
    await flushDay([]);
    expect(text($('.gt-head .cb-state__title'))).toBe('Hôm nay cụm này không có suất chiếu');
    expect([select('Suất đang soát'), $('.gt-count')]).toEqual([null, null]);
    expect(await scan('T.1')).toEqual([]);
    expect(statsCalls()).toEqual([]);
    await click('Tải lại');
    await flushDay();
    expect(chosen()).toBe(S1);
  });

  it('đổi cụm: đang tải thì chưa soát, suất của cụm cũ về muộn thì bỏ', async () => {
    fakeIntervals();
    const { ctrl, rap, scan, choose, options, select, dayCalls, statsCalls, settle, flushDay, boot } = await setup({ cinemas: CINEMAS });
    await boot();
    expect(text(select('Cụm rạp')!.selectedOptions[0])).toBe('Mây Xanh Quận 1');
    vi.advanceTimersByTime(5 * MINUTE);
    statsCalls();
    const old = dayCalls();
    await choose('Cụm rạp', 'Mây Xanh Thủ Đức');
    expect(rap.cinema()?.id).toBe('c2');
    expect(select('Suất đang soát')).toBeNull();
    expect(await scan('T.1')).toEqual([]);
    const params = await flushDay([show('t1', '20:00', 'Phòng 1', 'm1', { cinemaId: 'c2' })]);
    expect(params.get('cinemaId')).toBe('c2');
    old.forEach((r) => r.flush(SHOWS));
    ctrl.match((r) => r.url === `${ADMIN}/movies`).forEach((r) => r.flush(MOVIES));
    await settle();
    expect(options()).toEqual(['20:00 · Hành Tinh Cuối Cùng · Phòng 1', ALL]);
    expect(statsCalls().map((r) => r.request.params.get('showtimeId'))).toEqual(['t1']);
    expect((await scan('T.2'))[0].request.body.showtimeIds).toEqual(['t1']);
  });
});

describe('GatePage: soát vé', () => {
  it('quét hợp lệ', async () => {
    const { $, $$, scan, settle, count, feedback, flushStats, boot } = await setup();
    await boot();
    const [call] = await scan('T.1');
    expect(call.request.body).toEqual({ qr: 'T.1', showtimeIds: ['s1'] });
    expect(text($('.gt-cam__hint'))).toContain('Đang kiểm vé…');
    call.flush(result());
    await settle();
    const box = $('.gt-result--ok')!;
    expect(box.getAttribute('role')).toBe('alert');
    expect(text(box.querySelector('.gt-result__title'))).toBe('Hợp lệ');
    expect(text(box.querySelector('.gt-result__main'))).toBe('Phòng 3 · 19:30');
    expect(text(box.querySelector('.gt-result__seat'))).toBe('Ghế F7, F8');
    expect(text(box.querySelector('.gt-result__sub'))).toBe('Hành Tinh Cuối Cùng · 2 khách');
    expect(text(box.querySelector('.gt-result__foot'))).toBe('Đã phát âm báo và rungTự quay lại quét sau 1,5 giây');
    expect(feedback.play).toHaveBeenCalledExactlyOnceWith(true);
    await flushStats(guests(88, 120));
    expect(count()).toContain('88/ 120');
    expect($$('.gt-item').map(text)).toEqual(['19:12Ghế F7, F8 · Phòng 3 · 2 khách']);
    expect($('.gt-item__ic--ok svg')!.getAttribute('aria-label')).toBe('Hợp lệ');
  });

  it('vé đã dùng', async () => {
    const { $, scanned, statsCalls, feedback, boot } = await setup();
    await boot();
    expect(text($('.gt-recent'))).toBe('10 lượt quét gần nhấtChưa quét vé nào');
    feedback.done = { sound: true, vibrate: false };
    await scanned(USED);
    const box = $('.gt-result--bad')!;
    expect($('.gt-result--ok')).toBeNull();
    expect(text(box.querySelector('.gt-result__title'))).toBe('Không hợp lệ');
    expect(text(box.querySelector('.gt-result__main'))).toBe('Vé đã dùng lúc 19:05');
    expect(text(box.querySelector('.gt-result__sub'))).toBe('Ghế H4 · Phòng 3 · suất 19:30');
    expect(box.querySelector('.gt-result__seat')).toBeNull();
    expect(text(box.querySelector('.gt-result__foot'))).toBe('Đã phát âm báo lỗiTự quay lại quét sau 1,5 giây');
    expect(feedback.play).toHaveBeenCalledExactlyOnceWith(false);
    expect(text($('.gt-item__text'))).toBe('Vé đã dùng lúc 19:05 · Ghế H4');
    expect($('.gt-item__ic--bad svg')!.getAttribute('aria-label')).toBe('Không hợp lệ');
    expect(statsCalls()).toEqual([]);
  });

  it('máy không phát tiếng, không rung thì không nói đã phát', async () => {
    const { $, scanned, feedback, boot } = await setup();
    await boot();
    feedback.done = { sound: false, vibrate: false };
    await scanned(result());
    expect(text($('.gt-result__foot'))).toBe('Tự quay lại quét sau 1,5 giây');
  });

  it('mất mạng hiện dải báo, không phủ đỏ', async () => {
    const { $, scan, settle, feedback, boot } = await setup();
    await boot();
    offline((await scan('T.1'))[0]);
    await settle();
    expect(text($('.ad-banner--danger[role="alert"]'))).toBe(LOST);
    expect($('.gt-result')).toBeNull();
    expect(feedback.play).not.toHaveBeenCalled();
    expect(text($('.gt-recent'))).toContain('Chưa quét vé nào');
  });

  it('vé còn trong khung thì báo vừa quét xong', async () => {
    const { $, scan, scanned, settle, boot } = await setup();
    await boot();
    expect(text($('.gt-cam__hint'))).toBe('Đưa mã QR vào khungMáy tự quét, không cần bấm');
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await scanned(result());
    vi.advanceTimersByTime(1500);
    await settle();
    expect($('.gt-result')).toBeNull();
    expect(await scan('T.1')).toEqual([]);
    expect(text($('.gt-cam__hint'))).toContain('Vé này vừa quét xong');
  });

  it('nhập mã tay', async () => {
    const { $, box, button, click, type, scan, checkCalls, settle, boot } = await setup();
    await boot();
    expect($('.cb-sheet')).toBeNull();
    await click('Nhập mã tay');
    expect(text($('.cb-sheet__title'))).toBe('Nhập mã vé');
    expect(text($('.cb-sheet'))).toContain('Dùng khi mã QR bị mờ, rách hoặc màn hình điện thoại khách quá tối.');
    expect(text($('.cb-sheet .cb-field__hint'))).toBe('In ngay dưới mã QR, ví dụ 9PUUA8UA-1');
    expect(document.activeElement).toBe(box());
    expect([box()!.getAttribute('autocapitalize'), box()!.autocomplete]).toEqual(['characters', 'off']);
    expect(box()!.classList.contains('cb-field__input--mono')).toBe(true);
    expect(button('Kiểm tra vé')!.disabled).toBe(true);
    await type('   ');
    expect(button('Kiểm tra vé')!.disabled).toBe(true);
    // bảng đang mở: mã trong khung camera không được gửi
    expect(await scan('T.1')).toEqual([]);
    await type(' 9puua8ua-1 ');
    button('Kiểm tra vé')!.click();
    await settle();
    expect($('.cb-sheet')).toBeNull();
    const calls = checkCalls();
    expect(calls.map((r) => r.request.body)).toEqual([{ code: '9PUUA8UA-1', showtimeIds: ['s1'] }]);
    calls[0].flush(result({ seatLabels: ['F7'], guests: 1 }));
    await settle();
    expect(text($('.gt-result--ok .gt-result__seat'))).toBe('Ghế F7');
    await click('Nhập mã tay');
    expect(box()!.value).toBe('');
  });

  it('đóng bảng nhập tay thì nhận lại mã từ camera; mã trong khung từ lúc mở không bị gửi lại', async () => {
    const { click, scan, scanned, settle, boot } = await setup();
    await boot();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await scanned(result());
    vi.advanceTimersByTime(1500);
    await settle();
    await click('Nhập mã tay');
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(1000);
      expect(await scan('T.1')).toEqual([]);
    }
    await click('Đóng');
    expect(await scan('T.1')).toEqual([]);
    expect(await scan('T.2')).toHaveLength(1);
  });

  it('nhập tay hợp lệ rồi camera đọc được chính vé đó: không phủ đỏ, không phát tiếng lỗi, không thêm lượt', async () => {
    const { $, $$, click, type, scan, checkCalls, feedback, settle, boot, button } = await setup();
    await boot();
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    await click('Nhập mã tay');
    await type('9PUUA8UA-1');
    button('Kiểm tra vé')!.click();
    await settle();
    checkCalls()[0].flush(result());
    await settle();
    expect($('.gt-result--ok')).not.toBeNull();
    vi.advanceTimersByTime(1500);
    await settle();
    const [again] = await scan('T.1');
    again.flush(result({ result: 'ALREADY_USED', usedAt: NOW }));
    await settle();
    expect($('.gt-result')).toBeNull();
    expect(text($('.gt-cam__hint'))).toContain('Vé này vừa quét xong');
    expect($$('.gt-item')).toHaveLength(1);
    expect(feedback.play.mock.calls).toEqual([[true]]);
  });

  it('nhập tay bị mất mạng: báo lỗi, mở lại bảng còn mã đã gõ', async () => {
    const { $, box, click, type, checkCalls, settle, boot } = await setup();
    await boot();
    await click('Nhập mã tay');
    await type('9PUUA8UA-1');
    $<HTMLFormElement>('.cb-sheet form')!.requestSubmit();
    await settle();
    offline(checkCalls()[0]);
    await settle();
    expect(text($('.ad-banner--danger'))).toBe(LOST);
    await click('Nhập mã tay');
    expect(box()!.value).toBe('9PUUA8UA-1');
  });
});

describe('GatePage: camera', () => {
  it('mở camera ngay khi vào trang, video tắt tiếng và phát trong trang', async () => {
    const { $, scanner, boot } = await setup();
    await boot();
    const video = $<HTMLVideoElement>('.gt-cam video')!;
    expect(scanner.start).toHaveBeenCalledOnce();
    expect(scanner.video).toBe(video);
    expect([video.muted, video.hasAttribute('playsinline')]).toEqual([true, true]);
    expect(text($('.gt-cam__live'))).toBe('Camera đang bật');
    expect($('.gt-cam')!.getAttribute('aria-label')).toBe('Khung camera quét mã QR. Đưa mã QR vào khung, máy tự quét.');
  });

  it('camera bị từ chối', async () => {
    const { $, scanner, button, click, tapCamera, settle, boot } = await setup();
    await boot();
    scanner.state.set('denied');
    await settle();
    const why = 'Chưa được phép dùng camera. Bật quyền camera cho trang này rồi chạm để thử lại.';
    expect(text($('.gt-cam'))).toBe(why);
    expect($('.gt-cam')!.getAttribute('aria-label')).toBe(`Khung camera quét mã QR. ${why}`);
    expect($('.gt-cam__live')).toBeNull();
    await tapCamera();
    expect(scanner.start).toHaveBeenCalledTimes(2);
    expect(button('Nhập mã tay')!.disabled).toBe(false);
    await click('Nhập mã tay');
    expect($('.cb-sheet')).not.toBeNull();
  });

  it('mỗi trạng thái một lời; chỉ thử mở lại khi có thể mở được', async () => {
    const { $, scanner, tapCamera, settle, boot } = await setup();
    await boot();
    const seen: Record<string, [string, number]> = {};
    for (const state of ['on', 'starting', 'none', 'insecure', 'error'] as const) {
      scanner.state.set(state);
      await settle();
      scanner.start.mockClear();
      const said = text($('.gt-cam'));
      await tapCamera();
      seen[state] = [said, scanner.start.mock.calls.length];
    }
    expect(seen).toEqual({
      on: ['Camera đang bậtĐưa mã QR vào khungMáy tự quét, không cần bấm', 0],
      starting: ['Đang bật camera…', 0],
      none: ['Không tìm thấy camera. Bạn nhập mã tay nhé.', 1],
      insecure: ['Trình duyệt chỉ mở camera khi trang chạy qua HTTPS. Bạn nhập mã tay nhé.', 0],
      error: ['Camera gặp lỗi. Chạm để thử lại, hoặc bạn nhập mã tay nhé.', 1],
    });
  });

  it('âm báo còn khoá thì nhắc chạm; chạm khung camera là mở', async () => {
    const { $, feedback, tapCamera, settle, boot } = await setup();
    feedback.locked.set(true);
    await boot();
    expect(text($('.gt-cam__sound'))).toBe('Chạm để bật âm báo');
    await tapCamera();
    expect(feedback.unlock).toHaveBeenCalledOnce();
    feedback.locked.set(false);
    await settle();
    expect($('.gt-cam__sound')).toBeNull();
  });
});

describe('GatePage: vào và rời trang', () => {
  it('theme tối rồi trả lại', async () => {
    const { router, settle, boot } = await setup();
    const brand = () => [document.documentElement.dataset['theme'], document.documentElement.style.getPropertyValue('--brand-soft')];
    const light = brand();
    expect(light).toEqual(['light', expect.stringMatching(/^#/)]);
    await boot();
    expect(brand()[0]).toBe('dark');
    // màu rạp tính lại cho nền tối
    expect(brand()[1]).not.toBe(light[1]);
    await router.navigateByUrl('/quay');
    await settle();
    expect(brand()).toEqual(light);
  });

  it('rời trang: tắt camera, hết nhịp hỏi', async () => {
    fakeIntervals();
    const before = vi.getTimerCount();
    const track = Object.assign(new EventTarget(), { stop: vi.fn() });
    const getUserMedia = vi.fn(() => Promise.resolve({ getTracks: () => [track] }));
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never);
    const { $, ctrl, router, settle, boot } = await setup({ real: true });
    await boot();
    expect(text($('.gt-cam__live'))).toBe('Camera đang bật');
    expect(vi.getTimerCount()).toBeGreaterThan(before);
    await router.navigateByUrl('/quay');
    await settle();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(before);
    vi.advanceTimersByTime(10 * MINUTE);
    setVisibility('hidden');
    setVisibility('visible');
    await settle();
    expect(getUserMedia).toHaveBeenCalledOnce();
    ctrl.expectNone(() => true);
  });

  it('người soát vé không có link quầy', async () => {
    const { $$, ctrl, button, click, router, session, boot } = await setup();
    await boot();
    expect($$('.gt-bar a').map((a) => a.getAttribute('aria-label'))).toEqual(['Đổi mật khẩu']);
    expect(button('Đăng xuất')).toBeDefined();
    await click('Đăng xuất');
    ctrl.expectOne(`${AUTH}/logout`);
    expect(session.state()).toBe('out');
    expect(router.url).toBe('/dang-nhap');
  });

  it('có lối Đổi mật khẩu, nhớ màn đang mở', async () => {
    const { $, router, settle, boot } = await setup();
    await boot();
    const link = $<HTMLAnchorElement>('.gt-bar a[aria-label="Đổi mật khẩu"]')!;
    expect(link.querySelector('svg.cb-icon')).not.toBeNull();
    link.click();
    await settle();
    expect([router.url, $('video')]).toEqual(['/doi-mat-khau?tiep=%2Fsoat-ve', null]);
  });

  it('nút lùi theo vai trò: quản lý về trang quản trị, thu ngân kiêm soát vé về quầy; không có nút Đăng xuất', async () => {
    const cases: [StaffUser['roles'], string, string][] = [
      [['TENANT_OWNER'], 'Về trang quản trị', '/tong-quan'],
      [['CINEMA_MANAGER', 'CASHIER'], 'Về trang quản trị', '/tong-quan'],
      [['TICKET_CHECKER', 'CASHIER'], 'Về Bán tại quầy', '/quay'],
    ];
    for (const [roles, label, path] of cases) {
      const { $$, button, goto } = await setup({ user: { roles } });
      await goto();
      expect($$('.gt-bar a').map((a) => [a.getAttribute('aria-label'), a.getAttribute('href')])).toEqual([[label, path], ['Đổi mật khẩu', '/doi-mat-khau?tiep=%2Fsoat-ve']]);
      expect(button('Đăng xuất')).toBeUndefined();
      TestBed.resetTestingModule();
    }
  });

  it('hết phiên lúc đang mở bảng nhập tay: hộp thoại nhận phím và bấm được, không soát tiếp', async () => {
    const { $, router, click, type, scan, expire, settle, boot } = await setup();
    const dialog = TestBed.createComponent(SessionExpiredComponent);
    await boot();
    await click('Nhập mã tay');
    await type('9PUUA8UA-1');
    await expire();
    await dialog.whenStable();
    const again = dialog.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(document.activeElement).toBe(again);
    // Tab không lọt xuống bảng nhập tay, Esc không đóng bảng
    for (const key of ['Tab', 'Escape']) again.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    await settle();
    expect(document.activeElement).toBe(again);
    expect($('.cb-sheet')).not.toBeNull();
    again.click();
    await settle();
    expect(router.url).toBe('/dang-nhap?tiep=%2Fsoat-ve');
    expect($('.cb-sheet')).toBeNull();
    expect(await scan('T.1')).toEqual([]);
  });

  it('hết phiên thì mã trong khung không bị gửi liên tục', async () => {
    const { scan, expire, boot } = await setup();
    await boot();
    await expire();
    expect(await scan('T.1')).toEqual([]);
  });
});
