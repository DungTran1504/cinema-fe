import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Provider, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { MovieView, SeatMapSnapshot, SeatStateDto, ShowtimeDetail, ShowtimeView, TENANT_SLUG } from '@cinema/api-client';
import { Connection, SeatSocket, SeatsLive, SnapshotMsg } from '@cinema/realtime';
import { formatVND, ToastService } from '@cinema/ui';
import { TenantStore } from '../../core/tenant.store';
import { provideFakeTenant } from '../../core/tenant.store.fake';
import { loadHold, saveHold } from './hold.store';
import { SeatSelection } from './seat-selection';
import { SeatsPage } from './seats.page';

const CORE = '/api/v1/core/public';
const B = '/api/v1/booking';
const TENANT = `${CORE}/tenant`;
const REAL_TENANT: Provider = { provide: TENANT_SLUG, useValue: 'may-xanh' };

// jsdom không có ResizeObserver (SeatMap dùng để đo khung).
beforeAll(() => {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver ??= class {
    observe() {
      return;
    }
    unobserve() {
      return;
    }
    disconnect() {
      return;
    }
  };
});

const MOVIE: MovieView = {
  id: 'm1',
  title: 'Hành Tinh Cuối Cùng',
  durationMinutes: 128,
  ageRating: 'T13',
  genres: ['Khoa học viễn tưởng', 'phiêu lưu'],
  language: null,
  description: null,
  director: null,
  castNames: null,
  posterUrl: null,
  releaseDate: '2026-12-05',
  status: 'NOW_SHOWING',
  version: 0,
};

const detail = (id = 's1', extra: Partial<ShowtimeDetail> = {}): ShowtimeDetail => ({
  id,
  movie: MOVIE,
  cinemaId: 'c1',
  cinemaName: 'Mây Xanh Quận 1',
  roomName: 'Phòng 3',
  startsAt: '2026-12-12T12:30:00Z', // 19:30 T7 12/12 giờ VN
  endsAt: '2026-12-12T14:38:00Z',
  salesCloseAt: '2026-12-12T12:45:00Z',
  format: '2D',
  language: 'SUB',
  status: 'ON_SALE',
  prices: { NORMAL: 75000, VIP: 95000, COUPLE: 180000 },
  ...extra,
});

const seat = (seatId: string, label: string, col: number, status = 'AVAILABLE', price = 75000): SeatStateDto => ({
  seatId,
  label,
  type: 'NORMAL',
  price,
  status,
  heldBy: null,
  row: 0,
  col,
  span: 1,
});

const snap = (extra: Partial<SeatMapSnapshot> = {}): SeatMapSnapshot => ({
  showtimeId: 's1',
  version: 1,
  salesStatus: 'ON_SALE',
  salesCloseAt: '2026-12-12T12:45:00Z',
  startsAt: '2026-12-12T12:30:00Z',
  movieTitle: 'Hành Tinh Cuối Cùng',
  cinemaName: 'Mây Xanh Quận 1',
  roomName: 'Phòng 3',
  rows: 1,
  cols: 3,
  rowLabels: ['A'],
  seats: [seat('a1', 'A1', 0), seat('a2', 'A2', 1, 'AVAILABLE', 95000), seat('a3', 'A3', 2, 'SOLD')],
  ...extra,
});

const wsSnap = (seats: SeatStateDto[] = snap().seats): SnapshotMsg => ({ type: 'snapshot', ...snap(), seats });

const day = (id: string, startsAt: string): ShowtimeView => ({
  id,
  cinemaId: 'c1',
  roomId: 'r3',
  roomName: 'Phòng 3',
  movieId: 'm1',
  movieTitle: 'Hành Tinh Cuối Cùng',
  startsAt,
  endsAt: startsAt,
  salesCloseAt: null,
  format: '2D',
  language: 'SUB',
  status: 'ON_SALE',
  prices: {},
});

interface FakeFeed {
  id: string;
  snapshot: ReturnType<typeof signal<SnapshotMsg | null>>;
  seats: ReturnType<typeof signal<SeatsLive>>;
  connection: ReturnType<typeof signal<Connection>>;
  resync: ReturnType<typeof vi.fn>;
  close: ReturnType<typeof vi.fn>;
}

function fakeFeed(id: string): FakeFeed {
  return {
    id,
    snapshot: signal<SnapshotMsg | null>(null),
    seats: signal<SeatsLive>({}),
    connection: signal<Connection>('reconnecting'),
    resync: vi.fn(),
    close: vi.fn(),
  };
}

function setup(id = 's1', maxSeatsPerHold = 8, tenant: Provider = provideFakeTenant({ maxSeatsPerHold })) {
  const feeds: FakeFeed[] = [];
  const socket = {
    watch: vi.fn((sid: string) => {
      const f = fakeFeed(sid);
      feeds.push(f);
      return { ...f, version: signal(0), error: signal(null) };
    }),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), tenant, { provide: SeatSocket, useValue: socket }],
  });
  const nav = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  const ctrl = TestBed.inject(HttpTestingController);
  const toast = TestBed.inject(ToastService);
  const f: ComponentFixture<SeatsPage> = TestBed.createComponent(SeatsPage);
  f.componentRef.setInput('id', id);
  const el = f.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((r) => setTimeout(r));
    await f.whenStable();
  };
  /** REST suất + sơ đồ, rồi các suất trong ngày + số ghế còn. */
  const boot = async (d = detail(), s = snap(), more: { list?: ShowtimeView[]; avail?: { showtimeId: string; available: number; total: number }[] } = {}) => {
    await settle();
    ctrl.expectOne(`${CORE}/showtimes/${d.id}`).flush(d);
    ctrl.expectOne(`${B}/showtimes/${d.id}/seats`).flush(s);
    await settle();
    const list = ctrl.match((r) => r.url === `${CORE}/showtimes`);
    for (const r of list) {
      expect(r.request.params.get('cinemaId')).toBe('c1');
      expect(r.request.params.get('date')).toBe('2026-12-12');
      expect(r.request.params.get('movieId')).toBe('m1');
      r.flush(more.list ?? [day('s0', '2026-12-12T09:30:00Z'), day(d.id, d.startsAt), day('s2', '2026-12-12T14:45:00Z')]);
    }
    await settle();
    for (const r of ctrl.match((r) => r.url === `${B}/showtimes/availability`))
      r.flush(
        more.avail ?? [
          { showtimeId: 's0', available: 0, total: 200 },
          { showtimeId: d.id, available: 100, total: 200 },
          { showtimeId: 's2', available: 180, total: 200 },
        ],
      );
    await settle();
  };
  /** Feed đã có snapshot WebSocket và đang trực tiếp. */
  const goLive = async (seats = snap().seats) => {
    const feed = feeds[feeds.length - 1];
    feed.snapshot.set(wsSnap(seats));
    feed.seats.set(Object.fromEntries(seats.map((x) => [x.seatId, { status: x.status, heldBy: x.heldBy }])));
    feed.connection.set('live');
    await settle();
  };
  const seatEl = (sid: string) => el.querySelector<HTMLButtonElement>(`button[data-seat="${sid}"]`)!;
  const messages = () => toast.toasts().map((t) => t.message);
  const selection = () => f.debugElement.injector.get(SeatSelection);
  return { f, el, ctrl, nav, socket, feeds, settle, boot, goLive, seatEl, messages, selection };
}

const text = (e: Element | null | undefined) => e?.textContent?.trim() ?? '';

/** TenantStore thật, lần tải đầu (ở guard) lỗi mạng. */
async function failTenant(ctrl: HttpTestingController): Promise<TenantStore> {
  const store = TestBed.inject(TenantStore);
  const p = store.ensure();
  ctrl.expectOne(TENANT).error(new ProgressEvent('error'));
  expect(await p).toBe('error');
  return store;
}

const desktop = () => vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));

describe('SeatsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T11:00:00Z')); // 18:00 T7 12/12 giờ VN
  });
  afterEach(() => vi.useRealTimers());

  it('tiêu đề từ suất chiếu', async () => {
    const { el, socket, boot } = setup();
    await boot();
    expect(socket.watch).toHaveBeenCalledWith('s1');
    expect(text(el.querySelector('h1'))).toBe('Hành Tinh Cuối Cùng');
    expect(el.textContent).toContain('Mây Xanh Quận 1 · Phòng 3');
    expect(el.textContent).toContain('128 phút · 2D Phụ đề');
    const back = el.querySelector('a[aria-label="Quay lại chọn suất"]')!;
    expect(back.getAttribute('href')).toBe('/phim/m1?ngay=2026-12-12');
    // data-theme khai lại --brand, che màu rạp applyBrand đặt ở <html>.
    expect(el.querySelector('.dirB')).not.toBeNull();
    expect(el.querySelector('[data-theme]')).toBeNull();
  });

  it('chip đổi suất trong ngày', async () => {
    const { el, boot } = setup();
    await boot();
    const group = el.querySelector('[role="group"][aria-label="Đổi suất trong ngày"]')!;
    expect(text(group)).toContain('T7 · 12/12');
    const chips = [...group.querySelectorAll('.cb-showtime')];
    expect(chips.map((c) => text(c.querySelector('.cb-showtime__time')))).toEqual(['16:30', '19:30', '21:45']);
    expect(chips[0].tagName).toBe('BUTTON');
    expect(chips[0].classList).toContain('cb-showtime--soldout');
    expect(chips[1].getAttribute('aria-current')).toBe('true');
    expect(chips[1].classList).toContain('cb-showtime--sm');
    expect(chips[2].getAttribute('href')).toBe('/suat/s2/chon-ghe');
  });

  it('REST trước, WebSocket sau', async () => {
    const { seatEl, boot, goLive } = setup();
    await boot();
    expect(seatEl('a1').classList).toContain('cb-seat--available');
    await goLive([seat('a1', 'A1', 0, 'SOLD'), seat('a2', 'A2', 1), seat('a3', 'A3', 2, 'SOLD')]);
    expect(seatEl('a1').classList).toContain('cb-seat--sold');
  });

  it('ân hạn 5 giây', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T11:00:00Z'));
    const { el, boot } = setup();
    await boot();
    expect(el.querySelector('.cb-live-banner')).toBeNull();
    expect(el.querySelector('.cb-live')).not.toBeNull();
    vi.advanceTimersByTime(5000);
    await vi.advanceTimersByTimeAsync(20);
    expect(text(el.querySelector('.cb-live-banner'))).toContain('Đang kết nối lại');
  });

  it('nối lại thì báo một lần', async () => {
    const { feeds, messages, settle, boot, goLive } = setup();
    await boot();
    await goLive();
    feeds[0].connection.set('reconnecting');
    await settle();
    expect(messages()).toEqual([]);
    feeds[0].connection.set('live');
    await settle();
    feeds[0].connection.set('live');
    await settle();
    expect(messages()).toEqual(['Đã cập nhật sơ đồ ghế']);
  });

  it('bấm ghế thì giữ', async () => {
    const { el, ctrl, seatEl, settle, boot, goLive } = setup();
    await boot();
    await goLive();
    expect(el.querySelector('.cb-timer')).toBeNull();
    seatEl('a2').click();
    await settle();
    const req = ctrl.expectOne(`${B}/holds`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ showtimeId: 's1', seatIds: ['a2'] });
    req.flush({ holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T11:10:00Z', seatIds: ['a2'], status: 'ACTIVE' });
    await settle();
    expect(text(el.querySelector('.cb-timer [role="timer"]'))).toBe('10:00');
    expect(seatEl('a2').classList).toContain('cb-seat--mine');
    expect(text(el.querySelector('.cb-summary__seats .cb-summary__v'))).toBe('A2');
    expect(text(el.querySelector('.cb-summary__total .cb-summary__v'))).toBe(formatVND(95000));
  });

  it('Tiếp tục', async () => {
    const { el, ctrl, nav, seatEl, settle, boot, goLive } = setup();
    await boot();
    await goLive();
    seatEl('a1').click();
    await settle();
    ctrl.expectOne(`${B}/holds`).flush({ holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T11:10:00Z', seatIds: ['a1'], status: 'ACTIVE' });
    await settle();
    const btn = el.querySelector<HTMLButtonElement>('.cb-summary__action button')!;
    expect(text(btn)).toBe('Tiếp tục');
    expect(btn.disabled).toBe(false);
    btn.click();
    expect(nav).toHaveBeenCalledWith(['/suat', 's1', 'thanh-toan']);
  });

  it('hết giờ', async () => {
    const { el, selection, settle, boot } = setup();
    await boot();
    selection().expire();
    await settle();
    expect(text(el.querySelector('.cb-dialog__title'))).toBe('Hết thời gian giữ ghế');
    expect(text(el.querySelector('.cb-dialog__desc'))).toBe('Ghế bạn chọn đã được nhả. Bạn chọn lại ghế nhé.');
    expect(el.querySelector('.cb-dialog [aria-label="Đóng"]')).toBeNull();
    const again = [...el.querySelectorAll<HTMLButtonElement>('.cb-dialog button')].find((b) => text(b) === 'Chọn lại')!;
    again.click();
    await settle();
    expect(el.querySelector('.cb-dialog')).toBeNull();
  });

  it('giới hạn ghế mỗi lượt', async () => {
    const { ctrl, seatEl, messages, settle, boot, goLive } = setup('s1', 1);
    await boot();
    await goLive();
    seatEl('a1').click();
    await settle();
    ctrl.expectOne(`${B}/holds`).flush({ holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T11:10:00Z', seatIds: ['a1'], status: 'ACTIVE' });
    await settle();
    seatEl('a2').click();
    await settle();
    ctrl.expectNone(`${B}/holds/h1/seats`);
    expect(messages()).toEqual(['Bạn chỉ chọn được tối đa 1 ghế mỗi lượt']);
  });

  it('ghế 409 trống lại khi realtime báo', async () => {
    const { ctrl, feeds, seatEl, selection, messages, settle, boot, goLive } = setup();
    await boot();
    await goLive();
    seatEl('a1').click();
    await settle();
    ctrl
      .expectOne(`${B}/holds`)
      .flush({ code: 'SEAT_UNAVAILABLE', message: 'Ghế vừa có người khác chọn', details: { seatIds: ['a1'] } }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(messages()).toEqual(['Ghế A1 vừa có người khác chọn']);
    expect(feeds[0].resync).toHaveBeenCalledTimes(1);
    expect(seatEl('a1').classList).toContain('cb-seat--held');
    // realtime bắt kịp: ghế người kia giữ
    feeds[0].seats.update((s) => ({ ...s, a1: { status: 'HELD', heldBy: 'ONLINE' } }));
    await settle();
    expect(seatEl('a1').classList).toContain('cb-seat--held');
    expect(selection().taken().size).toBe(0);
    // lượt giữ người kia hết hạn
    feeds[0].seats.update((s) => ({ ...s, a1: { status: 'AVAILABLE', heldBy: null } }));
    await settle();
    expect(seatEl('a1').classList).toContain('cb-seat--available');
  });

  it('ngừng bán', async () => {
    const { el, boot } = setup();
    await boot(detail(), snap({ salesStatus: 'CLOSED' }));
    expect(text(el.querySelector('.cb-state__title'))).toBe('Suất này đã ngừng bán vé online');
    expect(text(el.querySelector('.cb-state__desc'))).toBe(
      'Suất 19:30 · Hành Tinh Cuối Cùng đã đóng bán trên trang này. Bạn chọn suất khác, hoặc hỏi quầy của rạp nếu còn ghế.',
    );
    const other = el.querySelector('.cb-state__actions a')!;
    expect(text(other)).toBe('Xem suất khác');
    expect(other.getAttribute('href')).toBe('/phim/m1?ngay=2026-12-12');
    expect(el.querySelector('.cb-seatmap')).toBeNull();
  });

  describe('phim ngừng chiếu', () => {
    // Backend: suất báo CLOSED, sơ đồ ghế vẫn ON_SALE vì quầy còn bán, lịch công khai không còn suất của phim.
    const stopped = (id = 's1') => detail(id, { status: 'CLOSED', movie: { ...MOVIE, status: 'STOPPED' } });
    const none = { list: [], avail: [] };
    const HOME = '/?cum=c1&ngay=2026-12-12';
    const CLOSED = 'Suất này đã ngừng bán vé online';
    const title = (el: HTMLElement) => text(el.querySelector('.cb-state__title'));
    const other = (el: HTMLElement) => el.querySelector('.cb-state__actions a')!;
    const refused = { code: 'SALES_CLOSED', message: 'Suất chiếu đã ngừng bán', details: {} };
    const conflict = { status: 409, statusText: 'Conflict' };

    it('đóng bán ngay từ lần tải đầu dù sơ đồ ghế còn bán; trang phim không còn nên các link về trang chủ', async () => {
      const { el, boot, goLive } = setup();
      await boot(stopped(), snap(), none);
      expect([title(el), el.querySelector('.cb-seatmap')]).toEqual([CLOSED, null]);
      expect([text(other(el)), other(el).getAttribute('href')]).toEqual(['Xem suất khác', HOME]);
      expect(el.querySelector('a[aria-label="Quay lại chọn suất"]')!.getAttribute('href')).toBe(HOME);
      expect([...el.querySelectorAll('.cb-showtime')].map(text)).toEqual(['19:30Ngừng bán']);
      await goLive();
      expect([title(el), el.querySelector('.cb-seatmap')]).toEqual([CLOSED, null]);
    });

    it('tải lỗi rồi Thử lại: chi tiết mới báo đóng bán thì theo bản mới', async () => {
      const { el, ctrl, settle, boot } = setup();
      await settle();
      ctrl.expectOne(`${CORE}/showtimes/s1`).flush(detail());
      ctrl.expectOne(`${B}/showtimes/s1/seats`).error(new ProgressEvent('error'), { status: 0 });
      await settle();
      ctrl.match((r) => r.url === `${CORE}/showtimes`).forEach((r) => r.flush([]));
      [...el.querySelectorAll<HTMLButtonElement>('.cb-state button')].find((b) => text(b) === 'Thử lại')!.click();
      await boot(stopped(), snap(), none);
      expect([title(el), other(el)?.getAttribute('href')]).toEqual([CLOSED, HOME]);
    });

    it('đang giữ ghế, bấm thêm ghế bị SALES_CLOSED: màn đóng bán, báo một lần, hỏi lại suất để link dùng được', async () => {
      const { el, ctrl, seatEl, settle, boot, goLive, messages } = setup();
      await boot();
      await goLive();
      seatEl('a1').click();
      await settle();
      ctrl.expectOne(`${B}/holds`).flush({ holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T11:10:00Z', seatIds: ['a1'], status: 'ACTIVE' });
      await settle();
      seatEl('a2').click();
      await settle();
      ctrl.expectOne(`${B}/holds/h1/seats`).flush(refused, conflict);
      await settle();
      expect([title(el), el.querySelector('.cb-seatmap'), messages()]).toEqual([CLOSED, null, ['Suất chiếu đã ngừng bán']]);
      ctrl.expectOne(`${CORE}/showtimes/s1`).flush(stopped());
      await settle();
      ctrl.match((r) => r.url === `${CORE}/showtimes`).forEach((r) => r.flush([]));
      await settle();
      expect([title(el), other(el).getAttribute('href')]).toEqual([CLOSED, HOME]);
      expect(el.querySelector('a[href="/suat/s2/chon-ghe"]')).toBeNull();
      ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`).flush({ holdId: 'h1', holdToken: null, expiresAt: '2026-12-12T11:10:00Z', seatIds: ['a1'], status: 'ACTIVE' });
      await settle();
      ctrl.expectOne((r) => r.method === 'DELETE' && r.url === `${B}/holds/h1`).flush(null);
      ctrl.verify();
    });

    it.each([
      ['hỏi lại suất bị lỗi', null],
      ['đóng bán vì quá giờ, phim còn chiếu', detail('s1', { status: 'CLOSED' })],
    ])('SALES_CLOSED mà %s: vẫn màn đóng bán, link về trang phim', async (_, fresh) => {
      const { el, ctrl, seatEl, settle, boot, goLive } = setup();
      await boot();
      await goLive();
      seatEl('a1').click();
      await settle();
      ctrl.expectOne(`${B}/holds`).flush(refused, conflict);
      await settle();
      const again = ctrl.expectOne(`${CORE}/showtimes/s1`);
      if (fresh) again.flush(fresh);
      else again.error(new ProgressEvent('error'), { status: 0 });
      await settle();
      expect([title(el), other(el).getAttribute('href')]).toEqual([CLOSED, '/phim/m1?ngay=2026-12-12']);
    });

    it('hỏi lại suất cũ về muộn sau khi đã sang suất khác thì bỏ', async () => {
      const { f, el, ctrl, seatEl, settle, boot, goLive } = setup();
      await boot();
      await goLive();
      seatEl('a1').click();
      await settle();
      ctrl.expectOne(`${B}/holds`).flush(refused, conflict);
      await settle();
      const late = ctrl.expectOne(`${CORE}/showtimes/s1`);
      f.componentRef.setInput('id', 's2');
      await boot(detail('s2', { startsAt: '2026-12-12T14:45:00Z' }));
      late.flush(stopped());
      await settle();
      expect([title(el), el.querySelector('.cb-seatmap') !== null]).toEqual(['', true]);
    });
  });

  describe('đóng bán thì nhả ghế', () => {
    const CLOSED = 'Suất này đã ngừng bán vé online';
    const EXP = '2026-12-12T11:10:00Z';
    const held = (extra: object = {}) => ({ holdId: 'h1', holdToken: null, expiresAt: EXP, seatIds: ['a1'], status: 'ACTIVE', ...extra });
    const title = (el: HTMLElement) => text(el.querySelector('.cb-state__title'));
    const releases = (ctrl: HttpTestingController) => ctrl.match((r) => r.method === 'DELETE');
    const getHold = (ctrl: HttpTestingController, id = 'h1') => ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/${id}`);
    const pendingOrder = {
      id: 'o1', code: 'MX-7K3Q9P', status: 'PENDING_PAYMENT', seats: [{ seatId: 'a1', label: 'A1', price: 75000, type: null }], showtime: { startsAt: '2026-12-12T12:30:00Z' },
    };

    /** Mở lại màn khi trình duyệt đã lưu lượt giữ h1 của suất. */
    async function reopened(d = detail(), s = snap()) {
      saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: EXP });
      const t = setup();
      await t.boot(d, s);
      return t;
    }
    /** Đang giữ A1 trên sơ đồ sống. */
    async function holding() {
      const t = await reopened();
      getHold(t.ctrl).flush(held());
      await t.settle();
      await t.goLive();
      return t;
    }
    /** Realtime báo suất vừa quá giờ bán. */
    const closeLive = async (t: Awaited<ReturnType<typeof holding>>) => {
      t.feeds[0].snapshot.set({ ...wsSnap(), salesStatus: 'CLOSED' });
      await t.settle();
    };

    it('đóng bán lúc đang giữ ghế: nhả', async () => {
      const t = await holding();
      expect([title(t.el), releases(t.ctrl)]).toEqual(['', []]);
      await closeLive(t);
      expect(title(t.el)).toBe(CLOSED);
      getHold(t.ctrl).flush(held());
      await t.settle();
      const rel = releases(t.ctrl);
      expect(rel.map((r) => [r.request.url, r.request.headers.get('X-Hold-Token')])).toEqual([[`${B}/holds/h1`, 't1']]);
      rel[0].flush(null);
      await t.settle();
      expect([loadHold('s1'), t.selection().mine().size, t.selection().expiresAt(), t.messages()]).toEqual([null, 0, undefined, []]);
      // Trạng thái còn đổi tiếp thì cũng không nhả lần nữa.
      await closeLive(t);
      t.ctrl.verify();
    });

    describe('rạp tắt bán online lúc đang giữ ghế', () => {
      const paused = async () => {
        const t = await holding();
        t.seatEl('a2').click();
        await t.settle();
        t.ctrl.expectOne(`${B}/holds/h1/seats`).flush({ code: 'ONLINE_SALES_PAUSED', message: 'x', details: {} }, { status: 409, statusText: 'x' });
        await t.settle();
        expect(t.nav).toHaveBeenCalledWith(['/rap-tam-ngung'], { skipLocationChange: true });
        // sang trang tạm ngưng thì màn này không còn
        t.f.destroy();
        return t;
      };

      it('nhả ghế cho quầy bán', async () => {
        const { ctrl, settle, messages } = await paused();
        getHold(ctrl).flush(held());
        await settle();
        const [rel, ...more] = releases(ctrl);
        expect([rel.request.url, rel.request.headers.get('X-Hold-Token'), more.length]).toEqual([`${B}/holds/h1`, 't1', 0]);
        rel.flush(null);
        await settle();
        expect([loadHold('s1'), messages()]).toEqual([null, []]);
        ctrl.verify();
      });

      it('tab khác vừa tạo đơn chờ trả từ lượt giữ này: không nhả, còn lối trả tiếp', async () => {
        const { ctrl, settle } = await paused();
        getHold(ctrl).flush(held({ status: 'CONVERTED', orderId: 'o1' }));
        await settle();
        ctrl.expectOne(`${B}/orders/o1`).flush(pendingOrder);
        await settle();
        expect([releases(ctrl), loadHold('s1')?.holdId]).toEqual([[], 'h1']);
        ctrl.verify();
      });

      it('không hỏi lại được: không chắc nên không nhả', async () => {
        const { ctrl, settle, messages } = await paused();
        getHold(ctrl).error(new ProgressEvent('error'), { status: 0 });
        await settle();
        expect([releases(ctrl), loadHold('s1')?.holdId, messages()]).toEqual([[], 'h1', []]);
      });
    });

    it('mở lại màn thì suất đã đóng bán: nhả lượt giữ đã lưu', async () => {
      const { el, ctrl, settle } = await reopened(detail('s1', { status: 'CLOSED' }));
      expect(title(el)).toBe(CLOSED);
      getHold(ctrl).flush(held());
      await settle();
      expect(releases(ctrl)).toEqual([]);
      getHold(ctrl).flush(held());
      await settle();
      expect(releases(ctrl).length).toBe(1);
    });

    it('nhả lỗi thì bỏ qua: không báo, không thử lại', async () => {
      const t = await holding();
      await closeLive(t);
      getHold(t.ctrl).flush(held());
      await t.settle();
      releases(t.ctrl)[0].error(new ProgressEvent('error'), { status: 0 });
      await t.settle();
      expect([title(t.el), t.messages(), loadHold('s1')]).toEqual([CLOSED, [], null]);
      t.ctrl.verify();
    });

    it('đóng bán mà có đơn chờ trả: không nhả', async () => {
      const { el, ctrl, settle } = await reopened(detail('s1', { status: 'CLOSED' }));
      getHold(ctrl).flush(held({ status: 'CONVERTED', orderId: 'o1' }));
      await settle();
      // Còn đang hỏi đơn.
      expect(releases(ctrl)).toEqual([]);
      ctrl.expectOne(`${B}/orders/o1`).flush(pendingOrder);
      await settle();
      expect([text(el.querySelector('.cb-dialog__title')), loadHold('s1')?.holdId]).toEqual(['Bạn đang có đơn chờ thanh toán', 'h1']);
      ctrl.verify();
    });

    it('tab khác vừa lấy lượt giữ này tạo đơn: không nhả, hiện hộp trả tiếp', async () => {
      const t = await holding();
      await closeLive(t);
      getHold(t.ctrl).flush(held({ status: 'CONVERTED', orderId: 'o1' }));
      await t.settle();
      t.ctrl.expectOne(`${B}/orders/o1`).flush(pendingOrder);
      await t.settle();
      expect([text(t.el.querySelector('.cb-dialog__title')), loadHold('s1')?.holdId]).toEqual(['Bạn đang có đơn chờ thanh toán', 'h1']);
      t.ctrl.verify();
    });

    it('tab khác vừa trả xong bằng lượt giữ này: không nhả', async () => {
      const t = await holding();
      await closeLive(t);
      getHold(t.ctrl).flush(held({ status: 'CONVERTED', orderId: 'o1' }));
      await t.settle();
      t.ctrl.expectOne(`${B}/orders/o1`).flush({ ...pendingOrder, status: 'PAID' });
      await t.settle();
      expect(title(t.el)).toBe(CLOSED);
      t.ctrl.verify();
    });

    it('không hỏi lại được lượt giữ: không chắc nên không nhả, không báo, không hỏi mãi', async () => {
      const t = await holding();
      await closeLive(t);
      getHold(t.ctrl).error(new ProgressEvent('error'), { status: 0 });
      await t.settle();
      expect([title(t.el), t.messages(), loadHold('s1')?.holdId]).toEqual([CLOSED, [], 'h1']);
      t.ctrl.verify();
    });

    it('chưa khôi phục được lượt giữ (mất mạng) mà suất đóng bán: không nhả', async () => {
      const { el, ctrl, settle } = await reopened(detail('s1', { status: 'CLOSED' }));
      getHold(ctrl).error(new ProgressEvent('error'), { status: 0 });
      await settle();
      expect([title(el), loadHold('s1')?.holdId]).toEqual([CLOSED, 'h1']);
      ctrl.verify();
    });

    it.each([['ACTIVE'], ['RELEASED'], ['CONVERTED']])('lượt giữ cũ báo %s: không xoá bản lưu của lượt giữ mới hơn', async (status) => {
      const H2 = { holdId: 'h2', holdToken: 't2', expiresAt: EXP };
      const t = await holding();
      saveHold('s1', H2);
      await closeLive(t);
      getHold(t.ctrl).flush(held({ status, orderId: null }));
      await t.settle();
      const rel = releases(t.ctrl);
      expect(rel.map((r) => r.request.url)).toEqual(status === 'ACTIVE' ? [`${B}/holds/h1`] : []);
      rel.forEach((r) => r.flush(null));
      await t.settle();
      expect(loadHold('s1')).toEqual(H2);
    });

    it('chi tiết suất chậm hoặc lỗi: không phải đóng bán nên không nhả', async () => {
      saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: EXP });
      const { el, ctrl, settle } = setup();
      await settle();
      getHold(ctrl).flush(held());
      ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(snap({ salesStatus: 'CLOSED' }));
      await settle();
      ctrl.expectOne(`${CORE}/showtimes/s1`).error(new ProgressEvent('error'), { status: 0 });
      await settle();
      expect([el.querySelector('app-offline-state') !== null, loadHold('s1')?.holdId]).toEqual([true, 'h1']);
      ctrl.verify();
    });

    it('từ suất đã đóng bán sang suất đang giữ ghế: ghế suất kia còn nguyên', async () => {
      const { f, el, ctrl, settle, boot } = setup();
      await boot(detail('s1', { status: 'CLOSED' }));
      expect(title(el)).toBe(CLOSED);
      saveHold('s2', { holdId: 'h2', holdToken: 't2', expiresAt: EXP });
      f.componentRef.setInput('id', 's2');
      await boot(detail('s2', { startsAt: '2026-12-12T14:45:00Z' }), snap({ showtimeId: 's2' }));
      getHold(ctrl, 'h2').flush(held({ holdId: 'h2' }));
      await settle();
      expect([title(el), releases(ctrl), loadHold('s2')?.holdId]).toEqual(['', [], 'h2']);
    });
  });

  describe('hết vé', () => {
    const soldSeats = () => snap().seats.map((x) => ({ ...x, status: 'SOLD' }));
    const more = {
      list: [day('s1', '2026-12-12T12:30:00Z'), day('s2', '2026-12-12T14:45:00Z'), day('s3', '2026-12-12T15:30:00Z')],
      avail: [
        { showtimeId: 's1', available: 0, total: 3 },
        { showtimeId: 's2', available: 50, total: 200 },
        { showtimeId: 's3', available: 0, total: 200 },
      ],
    };

    it('hết vé kèm suất khác còn vé', async () => {
      const { el, boot } = setup();
      await boot(detail(), snap({ seats: soldSeats() }), more);
      expect(text(el.querySelector('.cb-state__title'))).toBe('Suất 19:30 đã hết vé');
      expect(text(el.querySelector('.cb-state__desc'))).toBe('Hành Tinh Cuối Cùng · Mây Xanh Quận 1 không còn ghế trống ở suất này.');
      const group = el.querySelector('.seats-state [role="group"][aria-label="Suất khác còn vé hôm nay"]')!;
      expect(text(group.querySelector('.fl-micro'))).toBe('Còn vé hôm nay');
      const chips = [...group.querySelectorAll('a.cb-showtime')];
      expect(chips).toHaveLength(1);
      expect(chips[0].getAttribute('href')).toBe('/suat/s2/chon-ghe');
      expect(el.querySelector('.cb-seatmap')).toBeNull();
    });

    it('không có suất nào khác còn vé thì không có nhóm', async () => {
      const { el, boot } = setup();
      await boot(detail(), snap({ seats: soldSeats() }), { avail: [{ showtimeId: 's2', available: 0, total: 200 }] });
      expect(text(el.querySelector('.cb-state__title'))).toBe('Suất 19:30 đã hết vé');
      expect(el.querySelector('[aria-label="Suất khác còn vé hôm nay"]')).toBeNull();
    });

    it('hết vé nhưng còn lượt giữ của mình', async () => {
      saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T11:07:00Z' });
      const { el, boot } = setup();
      await boot(detail(), snap({ seats: soldSeats().map((x) => (x.seatId === 'a1' ? { ...x, status: 'HELD', heldBy: 'ONLINE' } : x)) }), more);
      expect(el.querySelector('.cb-seatmap')).not.toBeNull();
      expect(el.textContent).not.toContain('đã hết vé');
    });

    it('ngừng bán ưu tiên hơn hết vé', async () => {
      const { el, boot } = setup();
      await boot(detail(), snap({ salesStatus: 'CLOSED', seats: soldSeats() }), more);
      expect(text(el.querySelector('.cb-state__title'))).toBe('Suất này đã ngừng bán vé online');
    });
  });

  it('mất mạng thì Thử lại tải lại sơ đồ', async () => {
    const { el, ctrl, settle } = setup();
    await settle();
    ctrl.expectOne(`${CORE}/showtimes/s1`).error(new ProgressEvent('error'), { status: 0 });
    ctrl.expectOne(`${B}/showtimes/s1/seats`).error(new ProgressEvent('error'), { status: 0 });
    await settle();
    expect(el.querySelector('app-offline-state')).not.toBeNull();
    expect(text(el.querySelector('.cb-state__title'))).toBe('Mất kết nối mạng');
    [...el.querySelectorAll<HTMLButtonElement>('.cb-state button')].find((b) => text(b) === 'Thử lại')!.click();
    await settle();
    ctrl.expectOne(`${B}/showtimes/s1/seats`);
  });

  it('lỗi khác thì vẫn là lỗi chung', async () => {
    const { el, ctrl, settle } = setup();
    await settle();
    ctrl.expectOne(`${CORE}/showtimes/s1`).flush({ code: 'X', message: 'x', details: {} }, { status: 500, statusText: 'Err' });
    ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(snap());
    await settle();
    expect(el.querySelector('app-offline-state')).toBeNull();
    expect(text(el.querySelector('.cb-state__title'))).toBe('Không tải được dữ liệu');
  });

  it('không tìm thấy suất', async () => {
    const { el, ctrl, settle } = setup('x');
    await settle();
    ctrl.expectOne(`${CORE}/showtimes/x`).flush({ code: 'NOT_FOUND', message: 'x' }, { status: 404, statusText: 'Not Found' });
    ctrl.expectOne(`${B}/showtimes/x/seats`).flush({ code: 'NOT_FOUND', message: 'x' }, { status: 404, statusText: 'Not Found' });
    await settle();
    expect(text(el.querySelector('.cb-state__title'))).toBe('Không tìm thấy suất chiếu');
    expect(text(el.querySelector('.cb-state__desc'))).toBe('Suất này không còn trên trang bán vé. Bạn chọn suất khác nhé.');
    expect(el.querySelector('.cb-seatmap')).toBeNull();
  });

  it('đang tải giữ khung', async () => {
    const { el, settle } = setup();
    await settle();
    expect(el.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(el.querySelector('.cb-skel')).not.toBeNull();
    expect(el.querySelector('main')!.getAttribute('aria-busy')).toBe('true');
  });

  it('máy tính: khung xương ở main có aria-busy', async () => {
    desktop();
    try {
      const { el, settle, boot } = setup();
      await settle();
      expect(el.querySelector('main')!.getAttribute('aria-busy')).toBe('true');
      await boot();
      expect(el.querySelector('main')!.hasAttribute('aria-busy')).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('đổi suất bằng chip: đầu trang + chip giữ nguyên khi tải, focus không rơi về body', async () => {
    const { f, el, settle, boot } = setup();
    await boot();
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const s2 = el.querySelector<HTMLAnchorElement>('a[href="/suat/s2/chon-ghe"]')!;
    s2.focus();
    s2.click();
    f.componentRef.setInput('id', 's2');
    await settle();
    expect(text(el.querySelector('h1'))).toBe('Hành Tinh Cuối Cùng');
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toBe(s2);
    expect(s2.getAttribute('aria-current')).toBe('true');
    expect(el.querySelector('main')!.getAttribute('aria-busy')).toBe('true');
  });

  it('chuyển ngừng bán khi đang ở ghế: focus về chip suất đang xem', async () => {
    const { el, ctrl, seatEl, settle, boot, goLive } = setup();
    await boot();
    await goLive();
    seatEl('a1').focus();
    seatEl('a1').click();
    await settle();
    ctrl.expectOne(`${B}/holds`).flush({ code: 'SALES_CLOSED', message: 'Suất chiếu đã ngừng bán', details: {} }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(el.querySelector('.cb-seatmap')).toBeNull();
    expect(document.activeElement).toBe(el.querySelector('[aria-current="true"]'));
  });

  it('đổi suất', async () => {
    const { f, socket, feeds, settle, boot } = setup();
    await boot();
    f.componentRef.setInput('id', 's2');
    await settle();
    expect(feeds[0].close).toHaveBeenCalledTimes(1);
    expect(socket.watch).toHaveBeenLastCalledWith('s2');
    expect(feeds.length).toBe(2);
  });

  describe('nhả lượt giữ khi đổi suất', () => {
    const HOLD = { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T11:10:00Z', seatIds: ['a1'], status: 'ACTIVE' };
    async function holding() {
      const t = setup();
      await t.boot();
      await t.goLive();
      t.seatEl('a1').click();
      await t.settle();
      t.ctrl.expectOne(`${B}/holds`).flush(HOLD);
      await t.settle();
      vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      // jsdom không điều hướng thật khi RouterLink để trình duyệt tự xử lý (ctrl/meta-click)
      t.el.addEventListener('click', (e) => e.preventDefault());
      return t;
    }

    it('bấm chip suất khác thì nhả', async () => {
      const { el, ctrl, settle } = await holding();
      el.querySelector<HTMLAnchorElement>('a[href="/suat/s2/chon-ghe"]')!.click();
      await settle();
      const rel = ctrl.expectOne(`${B}/holds/h1`);
      expect(rel.request.method).toBe('DELETE');
      expect(rel.request.headers.get('X-Hold-Token')).toBe('t1');
      rel.flush(null);
    });

    it('ctrl/meta-click chip khác hoặc bấm chip suất đang xem thì không nhả', async () => {
      const { el, ctrl, settle, selection } = await holding();
      const s2 = el.querySelector<HTMLAnchorElement>('a[href="/suat/s2/chon-ghe"]')!;
      s2.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }));
      s2.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, metaKey: true }));
      el.querySelector<HTMLAnchorElement>('a[aria-current="true"]')!.click();
      await settle();
      ctrl.expectNone(`${B}/holds/h1`);
      expect(selection().holdId()).toBe('h1');
    });
  });

  it('huỷ màn: đóng feed và dọn hẹn giờ ân hạn', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T11:00:00Z'));
    const { f, feeds, boot } = setup();
    await boot();
    // còn hẹn giờ qua ngày của TodayService (dùng chung cả app), không thuộc màn
    const before = vi.getTimerCount();
    f.destroy();
    expect(feeds[0].close).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(before - 1);
  });

  it('máy tính: aside + Chọn ghế', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined }));
    try {
      const { el, boot } = setup();
      await boot();
      expect(el.querySelector('aside')).not.toBeNull();
      expect(text(el.querySelector('h1'))).toBe('Hành Tinh Cuối Cùng');
      expect(el.textContent).toContain('Rạp Mây Xanh · Mây Xanh Quận 1');
      expect(el.textContent).toContain('128 phút · Khoa học viễn tưởng');
      expect(el.textContent).toContain('T7 · 12/12 · Phòng 3 · 2D Phụ đề');
      expect(text(el.querySelector('h2'))).toBe('Chọn ghế');
      expect(el.textContent).toContain('Chạm vào ghế để giữ · tối đa 8 ghế mỗi lượt');
      const change = [...el.querySelectorAll('a')].find((a) => text(a) === 'Đổi phim')!;
      expect(change.getAttribute('href')).toBe('/?cum=c1&ngay=2026-12-12');
      expect(el.querySelector('.cb-summary--floating')).not.toBeNull();
      expect(el.querySelector('.cb-legend--stack')).not.toBeNull();
      expect(el.querySelector('.cb-showtime--sm')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rạp tạm ngưng khi giữ ghế', async () => {
    const { ctrl, nav, seatEl, settle, boot, goLive } = setup();
    await boot();
    await goLive();
    seatEl('a1').click();
    await settle();
    ctrl.expectOne(`${B}/holds`).flush({ code: 'ONLINE_SALES_PAUSED', message: 'Rạp đang tạm ngưng bán vé online', details: {} }, { status: 409, statusText: 'Conflict' });
    await settle();
    expect(TestBed.inject(TenantStore).onlineSales()).toBe(false);
    expect(nav).toHaveBeenCalledWith(['/rap-tam-ngung'], { skipLocationChange: true });
  });

  it('thử lại cũng tải lại rạp khi lần đầu lỗi', async () => {
    const { el, ctrl, settle } = setup('s1', 8, REAL_TENANT);
    const store = await failTenant(ctrl);
    await settle();
    ctrl.expectOne(`${CORE}/showtimes/s1`).error(new ProgressEvent('error'));
    ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(snap());
    await settle();
    [...el.querySelectorAll<HTMLButtonElement>('.cb-state button')].find((b) => text(b).includes('Thử lại'))!.click();
    await settle();
    ctrl.expectOne(TENANT).flush({ name: 'Rạp Mây Xanh', slug: 'may-xanh', logoUrl: null, brandColor: null });
    ctrl.expectOne(`${CORE}/showtimes/s1`);
    await settle();
    expect(store.state()).toBe('ready');
  });

  it('máy tính: chưa có tên rạp thì không có dấu phân cách thừa', async () => {
    desktop();
    try {
      const { el, ctrl, boot } = setup('s1', 8, REAL_TENANT);
      await failTenant(ctrl);
      await boot();
      expect(text(el.querySelector('.seats-info--lg .seats-micro'))).toBe('Mây Xanh Quận 1');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe('đơn chờ trả', () => {
    const pendingBoot = async (d = detail()) => {
      saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T12:40:00Z' });
      const t = setup();
      await t.boot(d);
      t.ctrl
        .expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`)
        .flush({ holdId: 'h1', holdToken: null, expiresAt: '2026-12-12T12:40:00Z', seatIds: ['f7', 'f8'], status: 'CONVERTED', orderId: 'o1' });
      await t.settle();
      t.ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/o1`).flush({
        id: 'o1',
        code: 'MX-7K3Q9P',
        status: 'PENDING_PAYMENT',
        seats: [
          { seatId: 'f7', label: 'F7', price: 75000, type: null },
          { seatId: 'f8', label: 'F8', price: 75000, type: null },
        ],
        showtime: { startsAt: '2026-12-12T12:30:00Z' },
      });
      await t.settle();
      return t;
    };
    const btn = (el: HTMLElement, label: string) => [...el.querySelectorAll<HTMLButtonElement>('.cb-dialog button')].find((b) => text(b) === label)!;

    it('hộp thoại đơn chờ trả', async () => {
      const { el, nav } = await pendingBoot();
      expect(text(el.querySelector('.cb-dialog__title'))).toBe('Bạn đang có đơn chờ thanh toán');
      expect(text(el.querySelector('.cb-dialog__desc'))).toBe('Ghế F7, F8 đang chờ thanh toán ở đơn MX-7K3Q9P. Muốn đổi ghế, bạn hủy đơn này trước.');
      expect(el.querySelector('.cb-dialog [aria-label="Đóng"]')).toBeNull();
      expect(btn(el, 'Hủy đơn và chọn lại ghế')).toBeTruthy();
      btn(el, 'Tiếp tục thanh toán').click();
      expect(nav).toHaveBeenCalledWith(['/suat', 's1', 'thanh-toan']);
    });

    it('phim ngừng chiếu: màn đóng bán nhưng vẫn còn lối trả tiếp đơn đang chờ', async () => {
      const { el, nav } = await pendingBoot(detail('s1', { status: 'CLOSED', movie: { ...MOVIE, status: 'STOPPED' } }));
      expect(text(el.querySelector('.cb-state__title'))).toBe('Suất này đã ngừng bán vé online');
      // Hủy rồi thì không chọn lại được: nói rõ, không mời chọn lại.
      expect(text(el.querySelector('.cb-dialog__desc'))).toBe(
        'Ghế F7, F8 đang chờ thanh toán ở đơn MX-7K3Q9P. Suất này đã ngừng bán online, nếu hủy đơn thì bạn không chọn lại ghế được.',
      );
      expect([btn(el, 'Hủy đơn và chọn lại ghế'), !!btn(el, 'Hủy đơn')]).toEqual([undefined, true]);
      btn(el, 'Tiếp tục thanh toán').click();
      expect(nav).toHaveBeenCalledWith(['/suat', 's1', 'thanh-toan']);
    });

    it.each([
      ['còn bán: giữ lại ghế để chọn tiếp', detail(), 'Hủy đơn và chọn lại ghế', true],
      ['đã đóng bán: nhả ghế luôn', detail('s1', { status: 'CLOSED' }), 'Hủy đơn', false],
    ])('hủy đơn, suất %s', async (_, d, label, rechoose) => {
      const { el, selection } = await pendingBoot(d);
      const cancel = vi.spyOn(selection(), 'cancelPending').mockResolvedValue('cancelled');
      btn(el, label).click();
      expect(cancel.mock.calls).toEqual([[rechoose]]);
    });

    it('suất chưa về thì chưa hiện hộp: chữ trong hộp tùy suất còn bán không', async () => {
      saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: '2026-12-12T12:40:00Z' });
      const { el, ctrl, settle, selection } = setup();
      await settle();
      ctrl.expectOne(`${B}/showtimes/s1/seats`).flush(snap());
      await settle();
      ctrl
        .expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`)
        .flush({ holdId: 'h1', holdToken: null, expiresAt: '2026-12-12T12:40:00Z', seatIds: ['f7'], status: 'CONVERTED', orderId: 'o1' });
      await settle();
      ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/o1`).flush({
        id: 'o1', code: 'MX-7K3Q9P', status: 'PENDING_PAYMENT', seats: [{ seatId: 'f7', label: 'F7', price: 75000, type: null }], showtime: { startsAt: '2026-12-12T12:30:00Z' },
      });
      await settle();
      expect([!!selection().pendingOrder(), el.querySelector('.cb-dialog')]).toEqual([true, null]);
      ctrl.expectOne(`${CORE}/showtimes/s1`).flush(detail('s1', { status: 'CLOSED' }));
      await settle();
      expect(btn(el, 'Hủy đơn')).toBeTruthy();
    });

    it('đã trả thì sang xác nhận', async () => {
      const { el, nav, selection } = await pendingBoot();
      vi.spyOn(selection(), 'cancelPending').mockResolvedValue('paid');
      btn(el, 'Hủy đơn và chọn lại ghế').click();
      await new Promise((r) => setTimeout(r));
      expect(nav).toHaveBeenCalledWith(['/don', 'o1', 'xac-nhan']);
    });
  });
});
