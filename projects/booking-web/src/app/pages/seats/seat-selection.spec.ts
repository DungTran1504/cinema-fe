import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HoldResult, OrderView, serverTimeInterceptor } from '@cinema/api-client';
import { ToastService } from '@cinema/ui';
import { clearHold, loadHold, saveHold } from './hold.store';
import { SeatSelection } from './seat-selection';

const B = '/api/v1/booking';
const EXP = '2026-12-12T12:40:00Z';
const MIN = 60_000;
// Giờ server lúc trả lời; dùng khi máy lệch giờ.
const SERVER_NOW = { headers: { Date: 'Sat, 12 Dec 2026 12:30:00 GMT' } };
const A1 = { id: 'a1', label: 'A1' };
const A2 = { id: 'a2', label: 'A2' };
const A3 = { id: 'a3', label: 'A3' };

const hold = (seatIds: string[], extra: Partial<HoldResult> = {}): HoldResult => ({
  holdId: 'h1',
  holdToken: 't1',
  expiresAt: EXP,
  seatIds,
  status: 'ACTIVE',
  ...extra,
});
const apiErr = (status: number, code: string, details: Record<string, unknown> = {}, message = 'Lỗi từ máy chủ') => ({
  body: { code, message, details },
  opts: { status, statusText: String(status) },
});
const fail = (req: TestRequest, e: ReturnType<typeof apiErr>) => req.flush(e.body, e.opts);

// Cho chuỗi promise của hàng đợi chạy hết (nhường một vòng sự kiện thật).
const settle = () => vi.advanceTimersByTimeAsync(0);

let http: HttpTestingController | undefined;

function setup() {
  TestBed.configureTestingModule({ providers: [provideHttpClient(withInterceptors([serverTimeInterceptor])), provideHttpClientTesting(), SeatSelection] });
  const sel = TestBed.inject(SeatSelection);
  const ctrl = (http = TestBed.inject(HttpTestingController));
  const toast = TestBed.inject(ToastService);
  const resync = vi.fn();
  const messages = () => toast.toasts().map((t) => t.message);
  const holdsReqs = () => ctrl.match((r) => r.url.startsWith(`${B}/holds`));
  /** Giữ sẵn A1 (+ A2) trên lượt giữ h1. */
  const holdSeats = async (two = false) => {
    await sel.init('s1', resync);
    const p1 = sel.toggle(A1, true);
    await settle();
    ctrl.expectOne(`${B}/holds`).flush(hold(['a1']));
    await p1;
    if (!two) return;
    const p2 = sel.toggle(A2, true);
    await settle();
    ctrl.expectOne(`${B}/holds/h1/seats`).flush(hold(['a1', 'a2'], { holdToken: null }));
    await p2;
  };
  return { sel, ctrl, toast, resync, messages, holdsReqs, holdSeats };
}

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-12T12:30:00Z'));
});
afterEach(() => {
  http?.verify();
  http = undefined;
  vi.useRealTimers();
});

describe('hold.store', () => {
  it('lưu theo suất ở cb-hold:<id>; JSON hỏng thì null', () => {
    saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: EXP });
    expect(JSON.parse(localStorage.getItem('cb-hold:s1')!)).toEqual({ holdId: 'h1', holdToken: 't1', expiresAt: EXP });
    expect(loadHold('s1')).toEqual({ holdId: 'h1', holdToken: 't1', expiresAt: EXP });
    expect(loadHold('s2')).toBeNull();
    clearHold('s1');
    expect(localStorage.getItem('cb-hold:s1')).toBeNull();
    localStorage.setItem('cb-hold:s1', '{x');
    expect(loadHold('s1')).toBeNull();
    localStorage.setItem('cb-hold:s1', '{"holdId":"h1"}');
    expect(loadHold('s1')).toBeNull();
  });
});

describe('SeatSelection', () => {
  it('ghế đầu tạo lượt giữ', async () => {
    const { sel, ctrl, resync } = setup();
    await sel.init('s1', resync);
    const p = sel.toggle(A1, true);
    expect([...sel.mine()]).toEqual(['a1']);
    expect(sel.busy()).toBe(true);
    await settle();
    const req = ctrl.expectOne(`${B}/holds`);
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ showtimeId: 's1', seatIds: ['a1'] });
    req.flush(hold(['a1']));
    await p;
    expect(sel.expiresAt()).toBe(Date.parse(EXP));
    expect(loadHold('s1')?.holdToken).toBe('t1');
    expect(sel.holdId()).toBe('h1');
    expect(sel.busy()).toBe(false);
  });

  it('máy nhanh 20 phút: đồng hồ đếm theo giờ server, không về 00:00', async () => {
    vi.setSystemTime(new Date('2026-12-12T12:50:00Z'));
    const { sel, ctrl, resync } = setup();
    await sel.init('s1', resync);
    const p = sel.toggle(A1, true);
    await settle();
    ctrl.expectOne(`${B}/holds`).flush(hold(['a1']), SERVER_NOW);
    await p;
    expect(Math.abs(sel.expiresAt()! - (Date.now() + 10 * MIN))).toBeLessThanOrEqual(1000);
  });

  it('bấm nhanh 2 ghế: một lượt giữ', async () => {
    const { sel, ctrl, resync, holdsReqs } = setup();
    await sel.init('s1', resync);
    void sel.toggle(A1, true);
    const p = sel.toggle(A2, true);
    expect(sel.mine()).toEqual(new Set(['a1', 'a2']));
    await settle();
    const first = holdsReqs();
    expect(first.length).toBe(1);
    expect(first[0].request.url).toBe(`${B}/holds`);
    first[0].flush(hold(['a1']));
    await settle();
    const add = ctrl.expectOne(`${B}/holds/h1/seats`);
    expect(add.request.method).toBe('POST');
    expect(add.request.headers.get('X-Hold-Token')).toBe('t1');
    expect(add.request.body).toEqual({ seatIds: ['a2'] });
    // backend trả holdToken null khi thêm ghế; hạn không đổi
    add.flush(hold(['a1', 'a2'], { holdToken: null, expiresAt: '2026-12-12T12:45:00Z' }));
    await p;
    expect(sel.expiresAt()).toBe(Date.parse(EXP));
    expect(loadHold('s1')?.holdToken).toBe('t1');
    expect(sel.mine()).toEqual(new Set(['a1', 'a2']));
  });

  it('409', async () => {
    const { sel, ctrl, toast, resync, messages } = setup();
    await sel.init('s1', resync);
    const p = sel.toggle(A1, true);
    await settle();
    fail(ctrl.expectOne(`${B}/holds`), apiErr(409, 'SEAT_UNAVAILABLE', { seatIds: ['a1'] }, 'Ghế vừa có người khác chọn'));
    await p;
    expect(sel.mine().size).toBe(0);
    expect(sel.taken().has('a1')).toBe(true);
    expect(sel.shake()?.id).toBe('a1');
    expect(messages()).toEqual(['Ghế A1 vừa có người khác chọn']);
    expect(toast.toasts()[0].tone).toBe('warning');
    expect(resync).toHaveBeenCalledTimes(1);
    expect(sel.expiresAt()).toBeUndefined();
    expect(loadHold('s1')).toBeNull();
  });

  it('forgetTaken: realtime đã báo ghế 409 thì thôi giữ trong taken', async () => {
    const { sel, ctrl, resync } = setup();
    await sel.init('s1', resync);
    const p = sel.toggle(A1, true);
    await settle();
    fail(ctrl.expectOne(`${B}/holds`), apiErr(409, 'SEAT_UNAVAILABLE', { seatIds: ['a1', 'a2'] }));
    await p;
    const before = sel.taken();
    sel.forgetTaken(['zz']);
    expect(sel.taken()).toBe(before);
    sel.forgetTaken(['a1']);
    expect([...sel.taken()]).toEqual(['a2']);
  });

  it('bỏ một ghế / bỏ ghế cuối', async () => {
    const { sel, ctrl, holdSeats } = setup();
    await holdSeats(true);
    const p1 = sel.toggle(A2, false);
    expect(sel.mine()).toEqual(new Set(['a1']));
    await settle();
    const rm = ctrl.expectOne(`${B}/holds/h1/seats/a2`);
    expect(rm.request.method).toBe('DELETE');
    expect(rm.request.headers.get('X-Hold-Token')).toBe('t1');
    rm.flush(hold(['a1'], { holdToken: null }));
    await p1;
    expect(sel.expiresAt()).toBe(Date.parse(EXP));

    const p2 = sel.toggle(A1, false);
    await settle();
    const rel = ctrl.expectOne(`${B}/holds/h1`);
    expect(rel.request.method).toBe('DELETE');
    expect(rel.request.headers.get('X-Hold-Token')).toBe('t1');
    rel.flush(null);
    await p2;
    expect(sel.mine().size).toBe(0);
    expect(sel.expiresAt()).toBeUndefined();
    expect(loadHold('s1')).toBeNull();
    expect(sel.holdId()).toBeUndefined();

    // chọn lại sau khi đã nhả thì tạo lượt giữ mới
    void sel.toggle(A1, true);
    await settle();
    expect(ctrl.expectOne(`${B}/holds`).request.method).toBe('POST');
  });

  it('tắt ghế khi lượt giữ đầu chưa trả về: nhả luôn, không để lượt giữ mồ côi', async () => {
    const { sel, ctrl, resync, holdsReqs } = setup();
    await sel.init('s1', resync);
    void sel.toggle(A1, true);
    const p = sel.toggle(A1, false);
    expect(sel.mine().size).toBe(0);
    await settle();
    const reqs = holdsReqs();
    expect(reqs.length).toBe(1);
    reqs[0].flush(hold(['a1']));
    await settle();
    const rel = ctrl.expectOne(`${B}/holds/h1`);
    expect(rel.request.method).toBe('DELETE');
    rel.flush(null);
    await p;
    expect(loadHold('s1')).toBeNull();
    expect(sel.expiresAt()).toBeUndefined();
    expect(sel.mine().size).toBe(0);
    expect(sel.busy()).toBe(false);
  });

  it('410 khi thêm ghế', async () => {
    const { sel, ctrl, holdSeats, messages } = setup();
    await holdSeats();
    const p = sel.toggle(A2, true);
    await settle();
    fail(ctrl.expectOne(`${B}/holds/h1/seats`), apiErr(410, 'HOLD_EXPIRED'));
    await p;
    expect(sel.expired()).toBe(true);
    expect(sel.mine()).toEqual(new Set(['a1']));
    expect(messages()).toEqual([]);
  });

  it('404 HOLD_NOT_FOUND khi bỏ ghế cũng là hết giờ', async () => {
    const { sel, ctrl, holdSeats } = setup();
    await holdSeats(true);
    const p = sel.toggle(A2, false);
    await settle();
    fail(ctrl.expectOne(`${B}/holds/h1/seats/a2`), apiErr(404, 'HOLD_NOT_FOUND'));
    await p;
    expect(sel.expired()).toBe(true);
    expect(sel.mine()).toEqual(new Set(['a1', 'a2']));
  });

  it('422', async () => {
    const { sel, ctrl, toast, holdSeats, messages } = setup();
    await holdSeats();
    const p = sel.toggle(A2, true);
    await settle();
    fail(ctrl.expectOne(`${B}/holds/h1/seats`), apiErr(422, 'MAX_SEATS_EXCEEDED', { max: 6 }, 'Mỗi lượt chỉ giữ tối đa 6 ghế'));
    await p;
    expect(messages()).toEqual(['Bạn chỉ chọn được tối đa 6 ghế mỗi lượt']);
    expect(toast.toasts()[0].tone).toBe('warning');
    expect(sel.mine()).toEqual(new Set(['a1']));
  });

  it('mất mạng', async () => {
    const { sel, ctrl, toast, resync } = setup();
    await sel.init('s1', resync);
    const p = sel.toggle(A1, true);
    await settle();
    ctrl.expectOne(`${B}/holds`).error(new ProgressEvent('error'));
    await p;
    expect(sel.mine().size).toBe(0);
    expect(toast.toasts().length).toBe(1);
    expect(toast.toasts()[0].tone).toBe('danger');
    expect(toast.toasts()[0].message).toContain('Mất kết nối mạng');
    expect(sel.busy()).toBe(false);
  });

  it('giữ ghế treo quá 15 giây: coi như mất mạng, hàng đợi chạy tiếp', async () => {
    const { sel, ctrl, resync, messages } = setup();
    await sel.init('s1', resync);
    const p = sel.toggle(A1, true);
    await settle();
    const stuck = ctrl.expectOne(`${B}/holds`);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(sel.busy()).toBe(false);
    expect(stuck.cancelled).toBe(true);
    expect(sel.mine().size).toBe(0);
    expect(messages()[0]).toContain('Mất kết nối mạng');
    await p;
    const p2 = sel.toggle(A2, true);
    await settle();
    ctrl.expectOne(`${B}/holds`).flush(hold(['a2']));
    await p2;
    expect(sel.mine()).toEqual(new Set(['a2']));
  });

  it('ngừng bán khi giữ ghế: báo cho màn và toast lỗi', async () => {
    const { sel, ctrl, toast, resync } = setup();
    await sel.init('s1', resync);
    expect(sel.salesClosed()).toBe(false);
    const p = sel.toggle(A1, true);
    await settle();
    fail(ctrl.expectOne(`${B}/holds`), apiErr(409, 'SALES_CLOSED', {}, 'Suất chiếu đã ngừng bán'));
    await p;
    expect(sel.salesClosed()).toBe(true);
    expect(sel.mine().size).toBe(0);
    expect(toast.toasts()[0]).toMatchObject({ tone: 'danger', message: 'Suất chiếu đã ngừng bán' });
  });

  it('rạp tạm ngưng bán online: hoàn tác ghế, báo cho màn, không toast', async () => {
    const { sel, ctrl, toast, resync } = setup();
    await sel.init('s1', resync);
    expect(sel.paused()).toBe(false);
    const p = sel.toggle(A1, true);
    await settle();
    fail(ctrl.expectOne(`${B}/holds`), apiErr(409, 'ONLINE_SALES_PAUSED', {}, 'Rạp đang tạm ngưng bán vé online'));
    await p;
    expect(sel.mine().size).toBe(0);
    expect(sel.paused()).toBe(true);
    expect(toast.toasts()).toEqual([]);
  });

  it('khôi phục sau tải lại', async () => {
    const { sel, ctrl, resync } = setup();
    saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: EXP });
    const p = sel.init('s1', resync);
    await settle();
    const g = ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`);
    expect(g.request.headers.get('X-Hold-Token')).toBe('t1');
    g.flush(hold(['a1', 'a2'], { holdToken: null, expiresAt: '2026-12-12T12:38:00Z' }));
    await p;
    expect(sel.mine()).toEqual(new Set(['a1', 'a2']));
    expect(sel.expiresAt()).toBe(Date.parse('2026-12-12T12:38:00Z'));
    expect(sel.holdId()).toBe('h1');
    expect(loadHold('s1')?.holdToken).toBe('t1');

    // thêm ghế vào lượt giữ đã khôi phục (token lấy từ bộ nhớ)
    const p2 = sel.toggle(A3, true);
    await settle();
    const add = ctrl.expectOne(`${B}/holds/h1/seats`);
    expect(add.request.headers.get('X-Hold-Token')).toBe('t1');
    add.flush(hold(['a1', 'a2', 'a3'], { holdToken: null }));
    await p2;

    // tải lại lần nữa nhưng lượt giữ đã hết hạn ⇒ xoá êm
    const p3 = sel.init('s1', resync);
    expect(sel.mine().size).toBe(0);
    await settle();
    ctrl.expectOne(`${B}/holds/h1`).flush(hold(['a1', 'a2', 'a3'], { holdToken: null, status: 'EXPIRED' }));
    await p3;
    expect(loadHold('s1')).toBeNull();
    expect(sel.mine().size).toBe(0);
    expect(sel.expiresAt()).toBeUndefined();
    expect(sel.holdId()).toBeUndefined();
  });

  it('khôi phục: máy đã qua hạn nhưng server còn ACTIVE thì vẫn khôi phục', async () => {
    vi.setSystemTime(new Date('2026-12-12T12:50:00Z'));
    const { sel, ctrl, resync } = setup();
    saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: EXP });
    const p = sel.init('s1', resync);
    await settle();
    ctrl.expectOne(`${B}/holds/h1`).flush(hold(['a1'], { holdToken: null }), SERVER_NOW);
    await p;
    expect(sel.mine()).toEqual(new Set(['a1']));
    expect(loadHold('s1')?.holdId).toBe('h1');
    expect(Math.abs(sel.expiresAt()! - (Date.now() + 10 * MIN))).toBeLessThanOrEqual(1000);
  });

  it.each([
    [403, 'HOLD_FORBIDDEN'],
    [404, 'HOLD_NOT_FOUND'],
  ])('khôi phục: lỗi %i thì xoá lượt giữ đã lưu', async (status, code) => {
    const { sel, ctrl, resync, messages } = setup();
    saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: EXP });
    const p = sel.init('s1', resync);
    await settle();
    fail(ctrl.expectOne(`${B}/holds/h1`), apiErr(status, code));
    await p;
    expect(loadHold('s1')).toBeNull();
    expect(sel.mine().size).toBe(0);
    expect(messages()).toEqual([]);
  });

  it('khôi phục: mất mạng thì giữ lượt giữ đã lưu và báo lỗi', async () => {
    const { sel, ctrl, resync, messages } = setup();
    saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: EXP });
    const p = sel.init('s1', resync);
    await settle();
    ctrl.expectOne(`${B}/holds/h1`).error(new ProgressEvent('error'));
    await p;
    expect(loadHold('s1')?.holdId).toBe('h1');
    expect(sel.mine().size).toBe(0);
    expect(messages()[0]).toContain('Mất kết nối mạng');
  });

  describe('khôi phục lỗi mạng rồi bấm ghế', () => {
    const reqLines = (reqs: TestRequest[]) => reqs.map((r) => `${r.request.method} ${r.request.url}`);
    async function offlineRestore() {
      const t = setup();
      saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: EXP });
      const p = t.sel.init('s1', t.resync);
      await settle();
      t.ctrl.expectOne(`${B}/holds/h1`).error(new ProgressEvent('error'));
      await p;
      return t;
    }

    it('lượt giữ cũ còn ACTIVE: nhận lại rồi thêm ghế, không tạo lượt mới', async () => {
      const { sel, holdsReqs } = await offlineRestore();
      const p = sel.toggle(A3, true);
      await settle();
      const get = holdsReqs();
      expect(reqLines(get)).toEqual([`GET ${B}/holds/h1`]);
      expect(get[0].request.headers.get('X-Hold-Token')).toBe('t1');
      get[0].flush(hold(['a1', 'a2'], { holdToken: null }));
      await settle();
      const add = holdsReqs();
      expect(reqLines(add)).toEqual([`POST ${B}/holds/h1/seats`]);
      expect(add[0].request.headers.get('X-Hold-Token')).toBe('t1');
      add[0].flush(hold(['a1', 'a2', 'a3'], { holdToken: null }));
      await p;
      expect(sel.mine()).toEqual(new Set(['a1', 'a2', 'a3']));
      expect(sel.expiresAt()).toBe(Date.parse(EXP));
      expect(sel.holdId()).toBe('h1');
      expect(loadHold('s1')?.holdToken).toBe('t1');
    });

    it('lượt giữ cũ đã hết hạn: xoá rồi tạo lượt mới', async () => {
      const { sel, ctrl, holdsReqs } = await offlineRestore();
      const p = sel.toggle(A3, true);
      await settle();
      ctrl.expectOne(`${B}/holds/h1`).flush(hold(['a1'], { holdToken: null, status: 'EXPIRED' }));
      await settle();
      const create = holdsReqs();
      expect(reqLines(create)).toEqual([`POST ${B}/holds`]);
      create[0].flush(hold(['a3'], { holdId: 'h2', holdToken: 't2' }));
      await p;
      expect(sel.mine()).toEqual(new Set(['a3']));
      expect(loadHold('s1')).toMatchObject({ holdId: 'h2', holdToken: 't2' });
    });

    it('vẫn mất mạng: hoàn tác ghế vừa bấm, giữ bản lưu, không tạo lượt mới', async () => {
      const { sel, ctrl, messages } = await offlineRestore();
      const p = sel.toggle(A3, true);
      await settle();
      ctrl.expectOne(`${B}/holds/h1`).error(new ProgressEvent('error'));
      await p;
      ctrl.expectNone(`${B}/holds`);
      expect(sel.mine().size).toBe(0);
      expect(loadHold('s1')?.holdId).toBe('h1');
      expect(messages().at(-1)).toContain('Mất kết nối mạng');
      expect(sel.busy()).toBe(false);
    });
  });

  it('init dọn các lượt giữ đã lưu hết hạn lâu hoặc hỏng', async () => {
    const { sel, resync } = setup();
    const keep = { holdId: 'h2', holdToken: 't2', expiresAt: EXP };
    // vừa hết hạn 5 phút: còn trong biên an toàn (giờ máy có thể lệch) nên chưa xoá
    const recent = { holdId: 'h5', holdToken: 't5', expiresAt: '2026-12-12T12:25:00Z' };
    saveHold('s2', keep);
    saveHold('s5', recent);
    saveHold('s3', { holdId: 'h3', holdToken: 't3', expiresAt: '2026-12-10T12:40:00Z' });
    localStorage.setItem('cb-hold:s4', '{x');
    localStorage.setItem('khac', '1');
    await sel.init('s1', resync);
    expect(loadHold('s2')).toEqual(keep);
    expect(loadHold('s5')).toEqual(recent);
    expect(localStorage.getItem('cb-hold:s3')).toBeNull();
    expect(localStorage.getItem('cb-hold:s4')).toBeNull();
    expect(localStorage.getItem('khac')).toBe('1');
  });

  it('Chọn lại', async () => {
    const { sel, ctrl, holdSeats, messages } = setup();
    await holdSeats();
    sel.expire();
    expect(sel.expired()).toBe(true);
    const p = sel.reset();
    await settle();
    const rel = ctrl.expectOne(`${B}/holds/h1`);
    expect(rel.request.method).toBe('DELETE');
    fail(rel, apiErr(410, 'HOLD_EXPIRED'));
    await p;
    expect(sel.expired()).toBe(false);
    expect(sel.mine().size).toBe(0);
    expect(sel.expiresAt()).toBeUndefined();
    expect(sel.holdId()).toBeUndefined();
    expect(loadHold('s1')).toBeNull();
    expect(messages()).toEqual([]);
  });

  it('đổi suất: release nhả lượt giữ, không đụng expired; chưa có lượt giữ thì không gọi', async () => {
    const { sel, ctrl, holdSeats } = setup();
    await holdSeats();
    sel.expire();
    const p = sel.release();
    await settle();
    ctrl.expectOne(`${B}/holds/h1`).flush(null);
    await p;
    expect(sel.expired()).toBe(true);
    expect(sel.mine().size).toBe(0);
    expect(loadHold('s1')).toBeNull();
    await sel.release();
    ctrl.expectNone(() => true);
  });

  it('đổi suất khi lượt giữ đầu còn chờ: lượt giữ cũ vẫn được nhả, suất mới sạch', async () => {
    const { sel, ctrl, resync } = setup();
    await sel.init('s1', resync);
    void sel.toggle(A1, true);
    await settle();
    const create = ctrl.expectOne(`${B}/holds`);
    void sel.release();
    const p = sel.init('s2', vi.fn());
    expect(sel.mine().size).toBe(0);
    create.flush(hold(['a1']));
    await settle();
    expect(sel.expiresAt()).toBeUndefined();
    ctrl.expectOne(`${B}/holds/h1`).flush(null);
    await p;
    expect(loadHold('s1')).toBeNull();
    expect(sel.mine().size).toBe(0);
    expect(sel.holdId()).toBeUndefined();
    expect(sel.busy()).toBe(false);
  });
});

describe('SeatSelection — đơn chờ trả của lượt giữ', () => {
  const order = (status: string): OrderView =>
    ({
      id: 'o1',
      code: 'MX-7K3Q9P',
      status,
      seats: [
        { seatId: 'f7', label: 'F7', price: 75000, type: null },
        { seatId: 'f8', label: 'F8', price: 75000, type: null },
      ],
      showtime: { startsAt: '2026-12-12T12:30:00Z' },
    }) as unknown as OrderView;

  /** Lượt giữ đã lưu thành đơn chờ trả: init dừng sau khi nhận đơn. */
  async function pendingSetup(status = 'PENDING_PAYMENT') {
    const t = setup();
    saveHold('s1', { holdId: 'h1', holdToken: 't1', expiresAt: EXP });
    const p = t.sel.init('s1', t.resync);
    await settle();
    t.ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`).flush(hold(['f7', 'f8'], { holdToken: null, status: 'CONVERTED', orderId: 'o1' }));
    await settle();
    const g = t.ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/o1`);
    expect(g.request.headers.get('X-Hold-Token')).toBe('t1');
    g.flush(order(status));
    await p;
    return t;
  }

  it('lượt giữ có đơn chờ trả', async () => {
    const { sel } = await pendingSetup();
    expect(sel.pendingOrder()).toEqual({ orderId: 'o1', code: 'MX-7K3Q9P', labels: ['F7', 'F8'] });
    expect(loadHold('s1')).not.toBeNull();
    expect(sel.mine().size).toBe(0);
    expect(JSON.parse(localStorage.getItem('cb-order:o1')!).holdToken).toBe('t1');
  });

  it('đơn của lượt giữ đã xong', async () => {
    const { sel } = await pendingSetup('PAID');
    expect(sel.pendingOrder()).toBeUndefined();
    expect(loadHold('s1')).toBeNull();
  });

  it('có đơn chờ trả thì bấm ghế không tạo lượt giữ', async () => {
    const { sel, holdsReqs } = await pendingSetup();
    await sel.toggle(A1, true);
    await settle();
    expect(holdsReqs()).toEqual([]);
    expect(sel.mine().size).toBe(0);
  });

  it('hủy đơn rồi giữ lại ghế', async () => {
    const { sel, ctrl, messages } = await pendingSetup();
    const p = sel.cancelPending();
    await settle();
    const c = ctrl.expectOne(`${B}/orders/o1/cancel`);
    expect(c.request.method).toBe('POST');
    expect(c.request.headers.get('X-Hold-Token')).toBe('t1');
    c.flush(order('CANCELLED'));
    await settle();
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`).flush(hold(['f7', 'f8'], { holdToken: null }));
    expect(await p).toBe('cancelled');
    expect(sel.pendingOrder()).toBeUndefined();
    expect(sel.mine()).toEqual(new Set(['f7', 'f8']));
    expect(sel.expiresAt()).toBe(Date.parse(EXP));
    expect(messages()).toContain('Đã hủy đơn MX-7K3Q9P. Bạn chọn lại ghế nhé.');
  });

  it('hủy đơn ở suất đã đóng bán: nhả ghế luôn, không mời chọn lại', async () => {
    const { sel, ctrl, messages } = await pendingSetup();
    const p = sel.cancelPending(false);
    await settle();
    ctrl.expectOne(`${B}/orders/o1/cancel`).flush(order('CANCELLED'));
    await settle();
    ctrl.expectNone((r) => r.method === 'GET' && r.url === `${B}/holds/h1`);
    const d = ctrl.expectOne((r) => r.method === 'DELETE' && r.url === `${B}/holds/h1`);
    expect(d.request.headers.get('X-Hold-Token')).toBe('t1');
    d.flush(null);
    expect(await p).toBe('cancelled');
    expect([sel.pendingOrder(), sel.mine().size, sel.expiresAt(), loadHold('s1')]).toEqual([undefined, 0, undefined, null]);
    expect(messages()).toEqual(['Đã hủy đơn MX-7K3Q9P.']);
  });

  it('hủy đúng lúc đã trả', async () => {
    const { sel, ctrl } = await pendingSetup();
    const p = sel.cancelPending();
    await settle();
    fail(ctrl.expectOne(`${B}/orders/o1/cancel`), apiErr(409, 'ORDER_ALREADY_PAID'));
    expect(await p).toBe('paid');
    expect(sel.pendingOrder()).toBeDefined();
  });

  it('đơn không còn chờ thì khôi phục lại lượt giữ', async () => {
    const { sel, ctrl } = await pendingSetup();
    const p = sel.cancelPending();
    await settle();
    fail(ctrl.expectOne(`${B}/orders/o1/cancel`), apiErr(409, 'ORDER_NOT_PENDING'));
    await settle();
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/o1`).flush(order('CANCELLED'));
    await settle();
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`).flush(hold(['f7', 'f8'], { holdToken: null }));
    await p;
    expect(sel.pendingOrder()).toBeUndefined();
    expect(sel.mine()).toEqual(new Set(['f7', 'f8']));
  });

  it('đơn đã trả trước khi hủy', async () => {
    const { sel, ctrl, toast } = await pendingSetup();
    const p = sel.cancelPending();
    await settle();
    fail(ctrl.expectOne(`${B}/orders/o1/cancel`), apiErr(409, 'ORDER_NOT_PENDING'));
    await settle();
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/orders/o1`).flush(order('PAID'));
    expect(await p).toBe('paid');
    expect(sel.pendingOrder()).toBeDefined();
    expect(loadHold('s1')).not.toBeNull();
    expect(toast.toasts()).toEqual([]);
  });

  it('hủy khi lượt giữ đã hết hạn thì bấm ghế tạo lượt giữ mới', async () => {
    const { sel, ctrl } = await pendingSetup();
    const p = sel.cancelPending();
    await settle();
    ctrl.expectOne(`${B}/orders/o1/cancel`).flush(order('CANCELLED'));
    await settle();
    ctrl.expectOne((r) => r.method === 'GET' && r.url === `${B}/holds/h1`).flush(hold(['f7', 'f8'], { holdToken: null, status: 'EXPIRED' }));
    expect(await p).toBe('cancelled');
    expect(loadHold('s1')).toBeNull();
    const t = sel.toggle(A1, true);
    await settle();
    ctrl.expectNone((r) => r.url === `${B}/holds/h1/seats`);
    ctrl.expectOne((r) => r.method === 'POST' && r.url === `${B}/holds`).flush(hold(['a1'], { holdId: 'h2', holdToken: 't2' }));
    await t;
  });

  it('cổng bận khi hủy', async () => {
    const { sel, ctrl, toast } = await pendingSetup();
    const p = sel.cancelPending();
    await settle();
    fail(ctrl.expectOne(`${B}/orders/o1/cancel`), apiErr(502, 'GATEWAY_ERROR', {}, 'Cổng bận'));
    expect(await p).toBe('failed');
    expect(toast.toasts().at(-1)).toMatchObject({ tone: 'danger', message: 'Cổng bận' });
    expect(sel.pendingOrder()).toBeDefined();
  });
});
